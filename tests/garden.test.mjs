// Progress garden: seed when a topic starts, a leaf per journey step, bloom on mastery.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadContentSync } from './helpers.mjs';
import { emptyState, migrate } from '../js/core/store.js';
import { addDays } from '../js/core/util.js';
import { buildSession, recordSession } from '../js/engine/sessions.js';
import { topicJourney, allJourneys, markStep } from '../js/engine/journey.js';
import { plantFor, plantLabel, growthMessage, bedSummary, MAX_LEAVES } from '../js/engine/garden.js';
import { mark } from '../js/engine/marking.js';

const C = loadContentSync();
const START = '2026-11-19';
const LEGACY = JSON.parse(readFileSync(new URL('./fixtures/legacy-states.json', import.meta.url), 'utf8'));

function freshState() {
  const s = emptyState();
  s.profile = { name: 'Test', startDate: START, examDate: addDays(START, 90), dailyMinutes: 50, garden: true, createdAt: Date.parse(START) };
  return s;
}
function play(state, spec, decide) {
  const results = spec.questions.map((qid) => {
    const q = C.qById[qid];
    const ok = decide(q);
    const resp = ok ? (q.type === 'numeric' ? String(Array.isArray(q.answer) ? q.answer[0] : q.answer) : q.type === 'text' ? q.answer[0] : q.answer) : (q.type === 'mcq' ? (q.answer + 1) % q.options.length : 'x');
    return { qid, resp, ok: mark(q, resp).ok };
  });
  const t = Date.parse(START + 'T10:00:00');
  return recordSession(state, spec, results, { startedAt: t - 60000, finishedAt: t, content: C });
}

test('a plant goes from empty pot to seed, leaves and bloom', () => {
  const s = freshState();
  const plant = () => plantFor(topicJourney('m-frac', s));
  assert.deepEqual(plant(), { stage: 'empty', leaves: 0 });
  assert.equal(plantLabel(plant()), 'Not planted yet');

  // Answering any Fractions question starts the topic: a seed.
  play(s, buildSession('practice', { topic: 'm-frac', seed: 'a', n: 1 }, s, C), () => false);
  s.sessions = []; // keep only the attempt, so no step is counted yet
  assert.deepEqual(plant(), { stage: 'seed', leaves: 0 });
  assert.equal(plantLabel(plant()), 'Seed planted');

  markStep(s, 'm-frac', 'learn');
  assert.deepEqual(plant(), { stage: 'growing', leaves: 1 });
  markStep(s, 'm-frac', 'explore');
  assert.equal(plant().leaves, 2);
  assert.equal(plantLabel(plant()), `2 of ${MAX_LEAVES} leaves`);

  for (let i = 0; i < 3; i++) play(s, buildSession('practice', { topic: 'm-frac', seed: 'b' + i }, s, C), () => true);
  assert.equal(plant().stage, 'bloom');
  assert.equal(plantLabel(plant()), 'In bloom — mastered');
});

test('growth messages are gentle and only appear when something grew', () => {
  const g = (b, a) => growthMessage(b, a, 'Fractions');
  assert.equal(g({ stage: 'growing', leaves: 2 }, { stage: 'growing', leaves: 2 }), null);
  assert.match(g({ stage: 'growing', leaves: 2 }, { stage: 'growing', leaves: 3 }).text, /grew a new leaf \(3 of 5\)/);
  assert.match(g({ stage: 'seed', leaves: 0 }, { stage: 'growing', leaves: 2 }).text, /2 new leaves/);
  assert.match(g({ stage: 'growing', leaves: 3 }, { stage: 'bloom', leaves: 3 }).text, /in bloom/);
  assert.match(g({ stage: 'empty', leaves: 0 }, { stage: 'seed', leaves: 0 }).text, /planted a seed/);
  assert.equal(g({ stage: 'bloom', leaves: 5 }, { stage: 'bloom', leaves: 5 }), null);
  assert.equal(g(null, { stage: 'seed', leaves: 0 }), null);
});

for (const [key, fx] of Object.entries(LEGACY)) {
  test(`existing student's garden shows work already done (${key})`, () => {
    const s = migrate(JSON.parse(JSON.stringify(fx.state)));
    const before = JSON.stringify(s);
    const js = allJourneys(s, C);
    let total = { bloom: 0, growing: 0, seed: 0, empty: 0 };
    for (const sub of C.subjects) {
      const b = bedSummary(sub.topics.map((t) => t.id), js);
      assert.equal(b.bloom + b.growing + b.seed + b.empty, b.total);
      for (const k of Object.keys(total)) total[k] += b[k];
    }
    // Every mastered topic blooms; every topic with answers has at least a seed.
    for (const [id, j] of Object.entries(js)) {
      const p = plantFor(j);
      if (j.mastered) assert.equal(p.stage, 'bloom', id);
      if (j.mastery.n > 0) assert.notEqual(p.stage, 'empty', id);
    }
    assert.equal(total.bloom, fx.expected.overview.mastered, 'blooms = topics mastered');
    assert.equal(JSON.stringify(s), before, 'reading the garden never changes saved progress');
  });
}
