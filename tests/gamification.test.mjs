// Phase 1 gamification: learning journey, challenge sessions, badges, and —
// most importantly — that saved progress from before this update is untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadContentSync } from './helpers.mjs';
import { emptyState, Store, MemoryAdapter, migrate } from '../js/core/store.js';
import { addDays } from '../js/core/util.js';
import { overview, readiness, priorityList, weeklyReport } from '../js/engine/analytics.js';
import { buildSession, recordSession, KINDS } from '../js/engine/sessions.js';
import { ensureTodayPlan } from '../js/engine/planner.js';
import { awardBadges, badgeById, allBadges, topicBadge, RULES } from '../js/engine/badges.js';
import { topicJourney, allJourneys, stepOpen, markStep, continueTopic, STEP_IDS, topicState } from '../js/engine/journey.js';
import { mark } from '../js/engine/marking.js';

const C = loadContentSync();
const START = '2026-11-19';
const LEGACY = JSON.parse(readFileSync(new URL('./fixtures/legacy-states.json', import.meta.url), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));

function freshState() {
  const s = emptyState();
  s.profile = { name: 'Test', startDate: START, examDate: addDays(START, 90), dailyMinutes: 50, garden: true, createdAt: Date.parse(START) };
  return s;
}

function rightAnswer(q) {
  if (q.type === 'numeric') return String(Array.isArray(q.answer) ? q.answer[0] : q.answer);
  if (q.type === 'text') return q.answer[0];
  return q.answer;
}

function play(state, spec, decide, dayIso) {
  const results = spec.questions.map((qid) => {
    const q = C.qById[qid];
    const ok = decide(q);
    const resp = ok ? rightAnswer(q) : (q.type === 'mcq' ? (q.answer + 1) % q.options.length : 'x');
    const m = mark(q, resp);
    return { qid, resp, ok: m.ok, mis: m.misconception };
  });
  const t = Date.parse(dayIso + 'T10:00:00');
  return recordSession(state, spec, results, { startedAt: t - 600000, finishedAt: t, content: C });
}

/* ---------- existing students' progress ---------- */

for (const [key, fx] of Object.entries(LEGACY)) {
  test(`saved progress from before the update is unchanged (${key})`, () => {
    const before = clone(fx.state);
    const store = new Store(new MemoryAdapter(clone(fx.state)));
    const s = store.get();
    // Every existing field is byte-for-byte the same; only the new keys are added.
    for (const k of Object.keys(before)) assert.deepEqual(s[k], before[k], `field ${k} changed`);
    assert.deepEqual(s.journey, {});
    assert.equal(s.journeyLast, null);
    // Everything the site computes from it is identical to the pre-update code.
    assert.deepEqual(overview(s, C), fx.expected.overview);
    assert.deepEqual(readiness(s, C), fx.expected.readiness);
    assert.deepEqual(priorityList(s, C, { todayIso: fx.today }), fx.expected.priority);
    assert.deepEqual(weeklyReport(s, C, 0), fx.expected.week0);
    const probe = clone(s);
    ensureTodayPlan(probe, C, fx.today);
    const strip = (p) => ({ ...p, generatedAt: 0 });
    assert.deepEqual(strip(probe.plans[fx.today]), strip(fx.expected.planToday), 'today’s plan changed');
  });

  test(`no badge is lost and earned badges keep their ids (${key})`, () => {
    const s = migrate(clone(fx.state));
    const before = clone(s.badges);
    const fresh = awardBadges(s, C);
    for (const [id, b] of Object.entries(before)) assert.deepEqual(s.badges[id], b, `badge ${id} changed`);
    for (const b of fresh) assert.ok(!before[b.id], 'only new badges are reported as new');
    for (const id of Object.keys(s.badges)) assert.ok(badgeById(C, id), `no display info for ${id}`);
  });

  test(`journey gives credit for work done before the update (${key})`, () => {
    const s = migrate(clone(fx.state));
    const js = allJourneys(s, C);
    for (const topic of Object.keys(s.lessonsDone)) {
      assert.ok(js[topic].steps.learn && js[topic].steps.explore, `${topic}: lesson read should count`);
    }
    for (const sess of s.sessions) {
      if (sess.topic && ['lesson', 'practice'].includes(sess.kind)) assert.ok(js[sess.topic].steps.practise);
      if (sess.topic && sess.kind === 'topictest') assert.ok(js[sess.topic].steps.check);
    }
    const ov = overview(s, C);
    for (const [id, j] of Object.entries(js)) assert.equal(j.mastered, ov.mastery[id].category === 'strong', `${id} mastery mismatch`);
  });
}

test('an empty or corrupt save still loads', () => {
  assert.deepEqual(new Store(new MemoryAdapter(null)).get().journey, {});
  assert.equal(migrate('nonsense').version, 1);
  const old = emptyState();
  delete old.journey; delete old.journeyLast;
  const st = new Store(new MemoryAdapter(old));
  assert.deepEqual(st.get().journey, {});
});

test('backups made before the update can still be restored', () => {
  const st = new Store(new MemoryAdapter());
  st.importJSON(JSON.stringify({ app: 'checkpoint-prep', state: LEGACY.reluctant.state }));
  assert.equal(st.get().attempts.length, LEGACY.reluctant.state.attempts.length);
  assert.deepEqual(st.get().journey, {});
});

/* ---------- journey ---------- */

test('journey steps open in order and are recorded', () => {
  const s = freshState();
  let j = topicJourney('m-frac', s);
  assert.equal(j.next, 'learn');
  assert.ok(stepOpen(j, 'learn'));
  assert.ok(!stepOpen(j, 'explore'));
  assert.equal(topicState(j, null), 'upcoming');

  markStep(s, 'm-frac', 'learn');
  markStep(s, 'm-frac', 'explore');
  j = topicJourney('m-frac', s);
  assert.equal(j.next, 'practise');
  assert.ok(stepOpen(j, 'practise'));
  assert.ok(!stepOpen(j, 'challenge'));
  assert.equal(continueTopic(s, C), 'm-frac');
  assert.equal(topicState(j, 'm-frac'), 'current');

  let flip = false;
  const half = () => (flip = !flip);
  play(s, buildSession('lesson', { topic: 'm-frac', subject: 'maths', seed: 'a' }, s, C), half, START);
  play(s, buildSession('challenge', { topic: 'm-frac', subject: 'maths', seed: 'b' }, s, C), half, START);
  j = topicJourney('m-frac', s);
  assert.ok(!j.mastered);
  assert.equal(j.next, 'check');
  assert.ok(stepOpen(j, 'check'));
  play(s, buildSession('topictest', { topic: 'm-frac', subject: 'maths', seed: 'c' }, s, C), half, START);
  j = topicJourney('m-frac', s);
  assert.equal(j.next, 'master', 'all five activities done, mastery still to come');
  for (let i = 0; i < 2; i++) play(s, buildSession('topictest', { topic: 'm-frac', subject: 'maths', seed: 'd' + i }, s, C), () => true, START);
  j = topicJourney('m-frac', s);
  assert.ok(j.mastered, 'all correct, including reasoning → mastered');
  assert.equal(j.next, null);
  assert.equal(j.doneCount, STEP_IDS.length);
  assert.ok(STEP_IDS.every((id) => stepOpen(j, id)), 'everything stays open to repeat');
});

test('earlier steps open once a later step was done through the plan', () => {
  const s = freshState();
  play(s, buildSession('examstyle', { topic: 'm-frac', seed: 'x' }, s, C), (q) => q.skill === 'knowledge', START);
  const j = topicJourney('m-frac', s);
  assert.ok(j.steps.challenge && !j.steps.learn);
  assert.equal(j.next, 'learn');
  for (const id of ['learn', 'explore', 'practise', 'challenge', 'check']) assert.ok(stepOpen(j, id), `${id} should be open`);
});

test('marking a step twice keeps the first time; master cannot be marked by hand', () => {
  const s = freshState();
  markStep(s, 'e-vocab', 'learn', 100);
  markStep(s, 'e-vocab', 'learn', 200);
  markStep(s, 'e-vocab', 'master', 300);
  assert.equal(s.journey['e-vocab'].learn, 100);
  assert.equal(s.journey['e-vocab'].master, undefined);
});

test('mastery from a strong diagnostic shows as mastered even without the steps', () => {
  const s = freshState();
  for (let i = 0; i < 3; i++) play(s, buildSession('practice', { topic: 'm-geom', seed: 'g' + i }, s, C), () => true, START);
  const j = topicJourney('m-geom', s);
  assert.ok(j.mastered);
  assert.equal(continueTopic(s, C), null, 'mastered topics are not offered under Continue');
});

/* ---------- challenge sessions ---------- */

test('topic challenge: short, on-topic, problem-solving questions with hints', () => {
  const s = freshState();
  assert.equal(KINDS.challenge.mode, 'feedback');
  assert.ok(KINDS.challenge.hints);
  for (const topic of Object.keys(C.topics)) {
    const spec = buildSession('challenge', { topic, subject: C.topics[topic].subject, seed: topic }, s, C);
    assert.ok(spec.questions.length >= 1 && spec.questions.length <= 6, `${topic}: ${spec.questions.length} questions`);
    for (const id of spec.questions) {
      const q = C.qById[id];
      assert.equal(q.topic, topic);
      assert.equal(q.pool, 'practice', 'never uses mock or diagnostic questions');
    }
    assert.equal(spec.timeLimitSec, null, 'never timed');
  }
  const spec = buildSession('challenge', { topic: 'm-reason', subject: 'maths', seed: 'x' }, s, C);
  assert.ok(spec.questions.every((id) => C.qById[id].skill !== 'knowledge'));
});

/* ---------- badges ---------- */

test('named topic badges cover every topic and fall back without badges.json', () => {
  assert.equal(topicBadge(C, 'm-frac').name, 'Fraction Explorer');
  assert.equal(topicBadge(C, 'e-grammar').name, 'Grammar Champion');
  assert.equal(topicBadge(C, 's-design').name, 'Science Investigator');
  const bare = { ...C, badges: { topicBadges: {}, milestones: [] } };
  assert.equal(topicBadge(bare, 'm-frac').name, 'Fractions mastered');
  assert.ok(allBadges(C).milestones.some((b) => b.id === 'checkpoint-ready'));
  assert.ok(!allBadges(bare).milestones.some((b) => b.id === 'checkpoint-ready'));
  for (const b of C.badges.milestones) assert.ok(RULES[b.rule], `${b.id} has a rule`);
});

test('improvement and persistence badges reward getting better, not speed', () => {
  const s = freshState();
  play(s, buildSession('practice', { topic: 'm-frac', seed: 'p1' }, s, C), () => false, START);
  assert.ok(!awardBadges(s, C).some((b) => b.id === 'improvement'));
  for (let i = 0; i < 3; i++) play(s, buildSession('practice', { topic: 'm-frac', seed: 'p' + (i + 2) }, s, C), () => true, addDays(START, i + 1));
  const fresh = awardBadges(s, C).map((b) => b.id);
  assert.ok(fresh.includes('improvement'));
  assert.ok(fresh.includes('topic:m-frac'));
  assert.ok(fresh.includes('persistence'), 'mastered after a weak first attempt');
  assert.equal(awardBadges(s, C).length, 0, 'never awarded twice');
});

test('a fast session earns nothing extra', () => {
  const a = freshState();
  const b = freshState();
  const spec = buildSession('practice', { topic: 'm-place', seed: 'same' }, a, C);
  const run = (s, ms) => {
    const results = spec.questions.map((qid) => ({ qid, resp: rightAnswer(C.qById[qid]), ok: true }));
    const t = Date.parse(START + 'T10:00:00');
    recordSession(s, spec, results, { startedAt: t - ms, finishedAt: t, content: C });
    return Object.keys(s.badges).length + awardBadges(s, C).length;
  };
  assert.equal(run(a, 30_000), run(b, 1_800_000));
});
