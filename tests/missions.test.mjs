// Story missions: content integrity, chapter order, unlocking, badges, and
// that missions never leak into practice, diagnostics, mocks or the plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadContentSync } from './helpers.mjs';
import { emptyState, migrate } from '../js/core/store.js';
import { addDays } from '../js/core/util.js';
import { overview, readiness, priorityList } from '../js/engine/analytics.js';
import { buildSession, recordSession, KINDS } from '../js/engine/sessions.js';
import { ensureTodayPlan } from '../js/engine/planner.js';
import { awardBadges, badgeById, allBadges } from '../js/engine/badges.js';
import { missionProgress, allMissionProgress, chapterOpen, missionUnlocked } from '../js/engine/missions.js';
import { buildContent } from '../js/core/content.js';
import { mark } from '../js/engine/marking.js';

const C = loadContentSync();
const START = '2026-11-19';
const LEGACY = JSON.parse(readFileSync(new URL('./fixtures/legacy-states.json', import.meta.url), 'utf8'));

function freshState() {
  const s = emptyState();
  s.profile = { name: 'Test', startDate: START, examDate: addDays(START, 90), dailyMinutes: 50, garden: true, createdAt: Date.parse(START) };
  return s;
}
function right(q) {
  if (q.type === 'numeric') return String(Array.isArray(q.answer) ? q.answer[0] : q.answer);
  if (q.type === 'text') return q.answer[0];
  return q.answer;
}
function play(state, spec, decide = () => true) {
  const results = spec.questions.map((qid) => {
    const q = C.qById[qid];
    const ok = decide(q);
    const resp = ok ? right(q) : (q.type === 'mcq' ? (q.answer + 1) % q.options.length : 'x');
    return { qid, resp, ok: mark(q, resp).ok };
  });
  const t = Date.parse(START + 'T10:00:00');
  return recordSession(state, spec, results, { startedAt: t - 60000, finishedAt: t, content: C });
}

test('every mission is complete and well formed', () => {
  assert.equal(C.missions.length, 4);
  const seen = new Set();
  for (const m of C.missions) {
    assert.ok(C.subjectById[m.subject], `${m.id}: subject`);
    assert.ok(m.title && m.intro && m.ending && m.blurb && m.icon, `${m.id}: text`);
    assert.ok(m.badge?.name && m.badge?.icon, `${m.id}: badge`);
    assert.ok(m.topics.length && m.topics.every((t) => C.topics[t]), `${m.id}: topics`);
    assert.ok(m.chapters.length >= 3, `${m.id}: chapters`);
    for (const c of m.chapters) {
      assert.ok(c.title && c.scene && c.caseNote, `${m.id}/${c.id}: text`);
      assert.ok(c.questions.length >= 2, `${m.id}/${c.id}: questions`);
      for (const id of c.questions) {
        const q = C.qById[id];
        assert.ok(q, `${id} missing`);
        assert.equal(q.pool, 'mission', `${id}: pool`);
        assert.ok(m.topics.includes(q.topic), `${id}: topic ${q.topic} is not one of the mission's topics`);
        assert.ok(!seen.has(id), `${id} used twice`);
        seen.add(id);
      }
    }
  }
  const missionQs = C.questions.filter((q) => q.pool === 'mission');
  assert.equal(missionQs.length, seen.size, 'every mission question is used in a chapter');
  const icons = allBadges(C).milestones.map((b) => b.icon).concat(allBadges(C).topics.map((b) => b.icon));
  assert.equal(new Set(icons).size, icons.length, 'badge icons are all different');
});

test('mission questions never appear in practice, diagnostics, mocks, challenges or the plan', () => {
  const s = freshState();
  for (const sub of ['maths', 'science', 'english']) {
    for (const kind of ['diagnostic', 'mock', 'mixed', 'weekly', 'mini']) {
      const spec = buildSession(kind, { subject: sub, seed: kind + sub }, s, C);
      assert.ok(spec.questions.every((id) => C.qById[id].pool !== 'mission'), `${kind} ${sub}`);
    }
  }
  for (const topic of Object.keys(C.topics)) {
    for (const kind of ['lesson', 'practice', 'examstyle', 'topictest', 'challenge']) {
      const spec = buildSession(kind, { topic, subject: C.topics[topic].subject, seed: kind + topic }, s, C);
      assert.ok(spec.questions.every((id) => C.qById[id].pool !== 'mission'), `${kind} ${topic}`);
    }
  }
  ensureTodayPlan(s, C, START);
  assert.ok(!s.plans[START].tasks.some((t) => t.type === 'mission'), 'never in the plan');
});

test('a chapter session: story order, feedback with hints, recorded with mission and chapter', () => {
  const s = freshState();
  assert.equal(KINDS.mission.mode, 'feedback');
  assert.ok(KINDS.mission.hints);
  const spec = buildSession('mission', { mission: 'missing-planet', chapter: 'c3' }, s, C);
  assert.deepEqual(spec.questions, ['mis-mpl-3a', 'mis-mpl-3b']);
  assert.equal(spec.title, 'The Missing Planet — Chapter 3: The temperature clue');
  assert.equal(spec.subject, 'science');
  assert.ok(spec.scene.includes('Captain Nova'));
  assert.equal(spec.timeLimitSec, null);
  const sess = play(s, spec);
  assert.equal(sess.mission, 'missing-planet');
  assert.equal(sess.chapter, 'c3');
  assert.ok(s.attempts.some((a) => a.qid === 'mis-mpl-3a' && a.t === 's-data'), 'answers count towards topic mastery');
  // An unknown mission or chapter builds an empty session (the app says "no questions").
  assert.equal(buildSession('mission', { mission: 'nope', chapter: 'c1' }, s, C).questions.length, 0);
});

test('missions unlock from started topics; chapters open in order and can be replayed', () => {
  const s = freshState();
  const m = C.missionById['missing-numbers'];
  let p = missionProgress(m, s);
  assert.ok(!p.unlocked);
  assert.ok(!chapterOpen(p, 'c1'), 'locked mission: nothing opens');
  s.journey = { 'm-seq': { learn: 1 } };
  p = missionProgress(m, s);
  assert.ok(p.unlocked && missionUnlocked(m, s));
  assert.ok(chapterOpen(p, 'c1') && !chapterOpen(p, 'c2'));
  assert.equal(p.next.id, 'c1');

  play(s, buildSession('mission', { mission: m.id, chapter: 'c1' }, s, C), () => false);
  p = missionProgress(m, s);
  assert.ok(p.done.c1, 'a chapter counts as finished even with wrong answers');
  assert.ok(chapterOpen(p, 'c1') && chapterOpen(p, 'c2') && !chapterOpen(p, 'c3'));
  assert.equal(p.next.id, 'c2');
});

test('finishing every chapter earns the mission badge, once', () => {
  const s = freshState();
  s.journey = { 's-earth': { learn: 1 } };
  const m = C.missionById['missing-planet'];
  for (const c of m.chapters.slice(0, -1)) play(s, buildSession('mission', { mission: m.id, chapter: c.id }, s, C));
  assert.ok(!awardBadges(s, C).some((b) => b.id === 'mission:missing-planet'));
  play(s, buildSession('mission', { mission: m.id, chapter: m.chapters.at(-1).id }, s, C), () => false);
  const fresh = awardBadges(s, C);
  assert.ok(fresh.some((b) => b.id === 'mission:missing-planet'));
  assert.equal(badgeById(C, 'mission:missing-planet').name, 'Planet Finder');
  assert.ok(missionProgress(m, s).complete);
  assert.equal(awardBadges(s, C).filter((b) => b.id.startsWith('mission:')).length, 0);
});

test('the site still works without missions.json', () => {
  const bare = buildContent({
    curriculum: C.curriculum,
    qMaths: { questions: C.questions.filter((q) => q.subject === 'maths' && q.pool !== 'mission') },
    qScience: { questions: C.questions.filter((q) => q.subject === 'science' && q.pool !== 'mission') },
    qEnglish: { questions: C.questions.filter((q) => q.subject === 'english' && q.pool !== 'mission') },
    lMaths: { lessons: Object.values(C.lessons).filter((l) => C.topics[l.topic].subject === 'maths') },
    lScience: { lessons: Object.values(C.lessons).filter((l) => C.topics[l.topic].subject === 'science') },
    lEnglish: { lessons: Object.values(C.lessons).filter((l) => C.topics[l.topic].subject === 'english') },
    passages: { passages: Object.values(C.passages) },
    writing: { tasks: C.writing },
    commandWords: { words: C.commandWords },
    badges: null,
    missions: null,
  });
  assert.deepEqual(bare.missions, []);
  assert.deepEqual(allMissionProgress(freshState(), bare), []);
  assert.ok(!allBadges(bare).milestones.some((b) => b.id.startsWith('mission:')));
});

for (const [key, fx] of Object.entries(LEGACY)) {
  test(`existing student: missions open from past work and change nothing (${key})`, () => {
    const s = migrate(JSON.parse(JSON.stringify(fx.state)));
    const before = JSON.stringify(s);
    const list = allMissionProgress(s, C);
    assert.ok(list.every((p) => p.unlocked), 'diagnostics already started every topic');
    assert.ok(list.every((p) => p.doneCount === 0));
    assert.equal(JSON.stringify(s), before, 'reading missions never changes saved progress');
    assert.deepEqual(overview(s, C), fx.expected.overview);
    assert.deepEqual(readiness(s, C), fx.expected.readiness);
    assert.deepEqual(priorityList(s, C, { todayIso: fx.today }), fx.expected.priority);
  });
}
