// Browser check with Playwright. Not part of `npm test` (it needs a browser).
// Run:  node tests/e2e/browser.mjs   (starts its own static server)
// Optional: SHOTS=dir to save screenshots at phone, tablet and desktop widths.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const KEY = 'checkpoint-prep:v1';
const ACTIVE = 'checkpoint-prep:active-session';
const LEGACY = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/legacy-states.json'), 'utf8'));
const QS = Object.fromEntries([
  ...['maths', 'science', 'english'].flatMap((s) => JSON.parse(readFileSync(join(ROOT, `data/questions/${s}.json`), 'utf8')).questions),
  ...JSON.parse(readFileSync(join(ROOT, 'data/missions.json'), 'utf8')).questions,
].map((q) => [q.id, q]));
const SHOTS = process.env.SHOTS || null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  const file = join(ROOT, path === '/' ? 'index.html' : path);
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log(`ok - ${name}`); }
  catch (e) { failures++; console.log(`not ok - ${name}\n   ${e.message.split('\n').join('\n   ')}`); }
}

/** A page with saved progress (and optionally an in-progress activity) already in storage. */
async function openWith(state, { active = null, viewport = { width: 1280, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(([k, v, ak, av]) => {
    if (!sessionStorage.getItem('__seeded')) {
      localStorage.clear();
      if (v) localStorage.setItem(k, v);
      if (av) localStorage.setItem(ak, av);
      sessionStorage.setItem('__seeded', '1');
    }
  }, [KEY, state ? JSON.stringify(state) : null, ACTIVE, active ? JSON.stringify(active) : null]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.errors = errors;
  return page;
}

async function visit(page, hash) {
  await page.goto(BASE + '#/' + hash);
  await page.waitForFunction(() => !document.querySelector('#main .loading'));
  await page.waitForTimeout(60);
  const broken = await page.locator('#main .empty', { hasText: /went wrong|not found/i }).count();
  assert.equal(broken, 0, `#/${hash} shows an error`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(wide <= 1, `#/${hash} scrolls sideways by ${wide}px`);
}

const saved = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const activeSpec = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), ACTIVE);

function rightAnswer(q) {
  if (q.type === 'numeric') return String(Array.isArray(q.answer) ? q.answer[0] : q.answer);
  if (q.type === 'text') return q.answer[0];
  return q.answer;
}

/** Answer the current feedback-mode question; returns the question. */
async function answer(page, correct) {
  const a = await activeSpec(page);
  const qid = a.spec.questions[a.quiz?.idx ?? 0];
  const q = QS[qid];
  const card = page.locator('.q-card');
  if (q.type === 'mcq') {
    const i = correct ? q.answer : [0, 1, 2, 3].find((x) => x !== q.answer && !(a.quiz?.answers?.[a.quiz.idx]?.tried || []).includes(x));
    await card.locator('.option').nth(i).click();
  } else if (q.type === 'multi') {
    const want = correct ? q.answer : [q.options.findIndex((_, i) => !q.answer.includes(i))];
    const opts = card.locator('.option');
    for (let i = 0; i < q.options.length; i++) {
      const on = (await opts.nth(i).getAttribute('aria-checked')) === 'true';
      if (on !== want.includes(i)) await opts.nth(i).click();
    }
  } else {
    await card.locator('input.answer-input').fill(correct ? rightAnswer(q) : '999999');
  }
  await card.getByRole('button', { name: /^Check/ }).click();
  return q;
}

const ROUTES = ['', 'plan', 'learn', 'learn?subject=science', 'learn/m-frac', 'practice', 'practice/writing', 'practice/command-words',
  'exams', 'progress', 'progress?tab=badges', 'progress?tab=garden', 'reports', 'settings', 'diagnostic',
  'journey', 'journey?subject=english', 'journey/m-frac', 'journey/e-grammar',
  'missions', 'missions/missing-planet', 'missions/grammar-detective'];

// 1. Every page works for students with real saved progress, and nothing they earned changes.
for (const [key, fx] of Object.entries(LEGACY)) {
  await check(`existing student "${key}": every page renders, progress untouched`, async () => {
    const page = await openWith(fx.state);
    const last = fx.state.sessions[fx.state.sessions.length - 1];
    for (const r of [...ROUTES, `result/${last.id}`]) await visit(page, r);
    const s = await saved(page);
    for (const k of ['attempts', 'sessions', 'badges', 'lessonsDone', 'srs', 'diagnostics', 'writing', 'stats', 'profile', 'backlog', 'weeklyFocus']) {
      assert.deepEqual(s[k], fx.state[k], `${k} changed`);
    }
    for (const [d, p] of Object.entries(fx.state.plans)) if (d < new Date().toISOString().slice(0, 10)) assert.deepEqual(s.plans[d], p, `past plan ${d} changed`);
    // The named badges appear on the achievements tab.
    await visit(page, 'progress?tab=badges');
    const earnedTopic = Object.keys(fx.state.badges).find((b) => b.startsWith('topic:'));
    if (earnedTopic) assert.ok(await page.locator('.badge:not(.locked)').count() >= Object.keys(fx.state.badges).length);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

// 2. Activities left half-finished before the update can be carried on.
await check('a practice quiz saved mid-way by the old version resumes and finishes', async () => {
  const fx = LEGACY.reluctant;
  const qids = Object.values(QS).filter((q) => q.topic === 'm-frac' && q.pool === 'practice').slice(0, 3).map((q) => q.id);
  const oldQuiz = { idx: 1, startedAt: Date.now() - 60000, answers: qids.map((_, i) => ({ resp: i === 0 ? rightAnswer(QS[qids[0]]) : null, checked: i === 0, ok: i === 0, hint: false, ns: false, flag: false, mis: null })) };
  const spec = { kind: 'practice', title: 'Fractions — topic practice', mode: 'feedback', subject: 'maths', topic: 'm-frac', taskId: null, part: null, questions: qids, timeLimitSec: null };
  const page = await openWith(fx.state, { active: { spec, quiz: oldQuiz } });
  await visit(page, '');
  assert.ok(await page.getByText('Fractions — topic practice').first().isVisible());
  await page.locator('.hcard.continue').getByRole('button', { name: 'Carry on' }).click();
  await page.waitForSelector('.q-card');
  for (let i = 1; i < 3; i++) {
    await answer(page, true);
    await page.getByRole('button', { name: /Next question|See results/ }).click();
  }
  await page.waitForSelector('.score-big');
  const s = await saved(page);
  assert.equal(s.sessions.length, fx.state.sessions.length + 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

await check('a mock saved mid-way by the old version resumes with its timer, no hints', async () => {
  const fx = LEGACY.quick;
  const qids = Object.values(QS).filter((q) => q.subject === 'science' && q.pool === 'mock').slice(0, 5).map((q) => q.id);
  const spec = { kind: 'mock', title: 'Science mock examination', mode: 'exam', subject: 'science', topic: null, taskId: null, part: null, questions: qids, timeLimitSec: 45 * 60 };
  const quiz = { idx: 2, startedAt: Date.now() - 5 * 60000, answers: qids.map(() => ({ resp: null, checked: false, ok: false, hint: false, ns: false, flag: false, mis: null })) };
  const page = await openWith(fx.state, { active: { spec, quiz } });
  await visit(page, 'quiz');
  assert.ok(await page.locator('.timer').isVisible());
  assert.equal(await page.getByRole('button', { name: /hint/i }).count(), 0);
  assert.equal(await page.getByRole('button', { name: /^Check/ }).count(), 0, 'mocks never check answers one by one');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// 3. A new topic journey, step by step, surviving a reload.
const blank = JSON.parse(JSON.stringify(LEGACY.reluctant.state));
Object.assign(blank, { attempts: [], sessions: [], badges: {}, lessonsDone: {}, srs: { questions: {}, topics: {} }, diagnostics: {}, diagParts: {}, diagSessions: {}, plans: {}, backlog: [], writing: [], weeklyFocus: {}, stats: { mistakesCorrected: 0 } });
delete blank.journey; delete blank.journeyLast;

await check('journey: learn → explore → practise with hint-and-retry, persists after reload', async () => {
  const page = await openWith(blank);
  await visit(page, 'journey/m-frac');
  assert.equal(await page.locator('.step.locked').count(), 5, 'only Learn is open at first');
  await page.getByRole('button', { name: 'Read the lesson' }).click();
  await page.waitForSelector('.lesson');
  await page.getByRole('button', { name: /I’ve read this/ }).click();
  for (const btn of await page.locator('.worked button').all()) {
    while (await btn.isVisible()) await btn.click();
  }
  await page.getByText('Explore step done').waitFor();
  await page.reload();
  await visit(page, 'journey/m-frac');
  assert.equal(await page.locator('.step.done').count(), 2, 'learn and explore saved');

  await page.getByRole('button', { name: 'Start guided practice' }).click();
  await page.waitForSelector('.q-card');
  // First wrong answer: encouragement and a hint, not the answer.
  await answer(page, false);
  await page.locator('.retry-box').waitFor();
  assert.match(await page.locator('.retry-box h4').innerText(), /getting closer|another approach/);
  assert.equal(await page.locator('.feedback').count(), 0, 'answer not revealed yet');
  // Second try, correct.
  await answer(page, true);
  await page.locator('.feedback.good').waitFor();
  assert.match(await page.locator('.feedback h4').innerText(), /improvement|second look|worked out/i);
  await page.getByRole('button', { name: /Next question/ }).click();
  // Second question: wrong twice → explanation, never a dead end.
  await answer(page, false);
  await page.locator('.retry-box').waitFor();
  await answer(page, false);
  await page.locator('.feedback.bad').waitFor();
  assert.ok(await page.getByText('Correct answer:').isVisible());
  await page.getByRole('button', { name: /Next question/ }).click();
  for (let i = 2; i < 5; i++) {
    await answer(page, true);
    await page.getByRole('button', { name: /Next question|See results/ }).click();
  }
  await page.waitForSelector('.journey-next');
  assert.match(await page.locator('.journey-next h3').innerText(), /Next step: Challenge/);
  const s = await saved(page);
  const sess = s.sessions[0];
  assert.equal(sess.kind, 'lesson');
  assert.equal(sess.score, 4, 'retry-correct counts as correct');
  assert.ok(sess.results[0].hint, 'retry-correct is marked as hinted (half mastery credit)');
  const att = s.attempts.find((a) => a.qid === sess.results[1].qid);
  assert.equal(att.ok, false);

  await page.reload();
  await visit(page, 'journey/m-frac');
  assert.equal(await page.locator('.step.done').count(), 3, 'practise saved after reload');
  await visit(page, '');
  assert.match(await page.locator('.hcard.continue').innerText(), /Fractions[\s\S]*Challenge/);
  // Keyboard: the Continue button is reachable and works with Enter.
  await page.locator('.hcard.continue .btn').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.q-card');
  assert.match(await page.locator('.quiz-top h1').innerText(), /challenge/i);
  assert.deepEqual(page.errors, []);
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await answer(page, false);
    await page.locator('.retry-box').waitFor();
    await page.screenshot({ path: join(SHOTS, 'retry-1280.png') });
  }
  await page.context().close();
});

await check('mocks stay exam-like: no hints, no retries, no badge notes', async () => {
  const page = await openWith(blank);
  await visit(page, 'exams');
  await page.getByRole('button', { name: /mock/i }).first().click();
  await page.waitForSelector('.q-card');
  assert.equal(await page.getByRole('button', { name: /hint/i }).count(), 0);
  assert.equal(await page.locator('.retry-box').count(), 0);
  const a = await activeSpec(page);
  assert.equal(a.spec.kind, 'mock');
  assert.ok(a.spec.timeLimitSec > 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

await check('garden: seed, leaves and bloom; growth notes; can be turned off', async () => {
  const page = await openWith(blank);
  await visit(page, 'progress?tab=garden');
  assert.equal(await page.locator('.plant.empty').count(), 29, 'a new student has 29 empty pots');
  // Learn + Explore on Fractions → 2 leaves.
  await visit(page, 'learn/m-frac?step=learn');
  await page.getByRole('button', { name: /I’ve read this/ }).click();
  assert.match(await page.locator('.lesson').innerText(), /your plant grew a leaf/);
  for (const btn of await page.locator('.worked button').all()) while (await btn.isVisible()) await btn.click();
  await visit(page, 'progress?tab=garden');
  const frac = page.locator('.plant', { has: page.locator('.plant-name', { hasText: /^Fractions$/ }) });
  assert.match(await frac.innerText(), /2 of 5 leaves/);
  // Practise → a third leaf and a note on the results page.
  await visit(page, 'journey/m-frac');
  await page.getByRole('button', { name: 'Start guided practice' }).click();
  for (let i = 0; i < 5; i++) {
    await answer(page, true);
    await page.getByRole('button', { name: /Next question|See results/ }).click();
  }
  await page.waitForSelector('.score-big');
  const note = await page.locator('.garden-note').innerText();
  assert.match(note, /Fractions plant (grew a new leaf \(3 of 5\)|is in bloom)/);
  await page.reload();
  await visit(page, 'progress?tab=garden');
  assert.match(await frac.innerText(), /3 of 5 leaves|In bloom/);
  assert.match(await frac.locator('a').getAttribute('aria-label'), /^Fractions: /);
  await visit(page, '');
  assert.equal(await page.getByRole('link', { name: /My garden/ }).count(), 1);
  // Turn the garden off: tab, dashboard link and notes disappear; progress is kept.
  await visit(page, 'settings');
  await page.getByLabel(/progress garden/i).uncheck();
  await visit(page, 'progress');
  assert.equal(await page.getByRole('tab', { name: 'Progress garden' }).count(), 0);
  await visit(page, '');
  assert.equal(await page.getByRole('link', { name: /My garden/ }).count(), 0);
  const s = await saved(page);
  await visit(page, `result/${s.sessions[0].id}`);
  assert.equal(await page.locator('.garden-note').count(), 0);
  await visit(page, 'progress?tab=garden');
  assert.match(await page.locator('#main').innerText(), /garden is turned off/);
  assert.equal(s.sessions.length, 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

await check('story mission: locked until a topic starts, scene, hint and retry, case note, next chapter, reload', async () => {
  const page = await openWith(blank);
  await visit(page, 'missions');
  assert.equal(await page.locator('.mission-card').count(), 4);
  assert.equal(await page.locator('.mission-card.locked').count(), 4, 'a brand-new student has every mission locked');
  await visit(page, 'missions/missing-planet');
  assert.equal(await page.getByRole('button', { name: /Start the mission/ }).count(), 0);
  // Starting Earth and space (reading its lesson) opens The Missing Planet.
  await visit(page, 'learn/s-earth?step=learn');
  await page.getByRole('button', { name: /I’ve read this/ }).click();
  await visit(page, 'missions');
  assert.equal(await page.locator('.mission-card.locked').count(), 3);
  await visit(page, '');
  await page.getByRole('link', { name: /Story missions/ }).click();
  await page.waitForSelector('.mission-grid');
  await page.locator('.mission-card', { hasText: 'The Missing Planet' }).click();
  await page.waitForSelector('.chapters');
  assert.equal(await page.locator('.chapters .step.locked').count(), 3, 'only chapter 1 is open');
  await page.getByRole('button', { name: 'Start the mission' }).click();
  await page.waitForSelector('.q-card');
  assert.match(await page.locator('.story-scene').innerText(), /Bolt’s chart/);
  assert.match(await page.locator('.quiz-top h1').innerText(), /Chapter 1: The gap in the chart/);
  // A wrong answer: hint and a second try, never the end of the story.
  await answer(page, false);
  await page.locator('.retry-box').waitFor();
  await answer(page, true);
  await page.locator('.feedback.good').waitFor();
  await page.getByRole('button', { name: /Next question/ }).click();
  assert.equal(await page.locator('.story-scene').count(), 0, 'the scene only shows with the first question');
  await answer(page, true);
  await page.getByRole('button', { name: /See results/ }).click();
  await page.waitForSelector('.mission-next');
  assert.match(await page.locator('.case-note').innerText(), /Mercury, Venus, Earth, Mars/);
  assert.match(await page.locator('.mission-next').innerText(), /1 of 4 chapters/);
  const s1 = await saved(page);
  assert.equal(s1.sessions.at(-1).mission, 'missing-planet');
  assert.equal(s1.sessions.at(-1).chapter, 'c1');
  assert.ok(s1.attempts.some((a) => a.qid === 'mis-mpl-1a' && a.t === 's-earth'), 'answers count towards Earth and space');
  // Straight on to chapter 2 from the results page.
  await page.getByRole('button', { name: /Next chapter: Bolt’s mixed-up log/ }).click();
  await page.waitForSelector('.q-card');
  assert.match(await page.locator('.quiz-top h1').innerText(), /Chapter 2/);
  await page.getByRole('button', { name: 'Leave' }).click();
  await page.reload();
  await visit(page, 'missions/missing-planet');
  assert.equal(await page.locator('.chapters .step.done').count(), 1, 'chapter 1 saved after reload');
  assert.match(await page.locator('.case-file').innerText(), /The gap in the chart/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// 4. Layout at phone, tablet and desktop widths.
for (const vp of [{ width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1280, height: 900 }]) {
  await check(`layout at ${vp.width}px has no sideways scrolling`, async () => {
    const page = await openWith(LEGACY.needsPush.state, { viewport: vp });
    for (const r of ['', 'journey', 'journey/m-frac', 'progress', 'progress?tab=badges', 'progress?tab=garden', 'learn/m-frac', 'missions', 'missions/missing-planet']) {
      await visit(page, r);
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `${(r || 'today').replace(/[/?=]/g, '-')}-${vp.width}.png`), fullPage: r === '' });
    }
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

await browser.close();
server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll browser checks passed');
process.exit(failures ? 1 : 0);
