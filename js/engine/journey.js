// Learning journey: six steps per topic, from Learn to Master.
// Pure functions of (state, content). Step completion is read from the new
// `state.journey` record AND from what older saves already contain
// (lessonsDone, sessions), so students keep credit for work done before
// the journey existed. Nothing here ever blocks the 90-day plan: the order
// only guides the journey page.

import { topicMastery, attemptsByTopic } from './analytics.js';

export const STEPS = [
  { id: 'learn', label: 'Learn', short: 'Learn', desc: 'Read the key idea and how it works.' },
  { id: 'explore', label: 'Explore', short: 'Explore', desc: 'Work through the examples one step at a time.' },
  { id: 'practise', label: 'Practise', short: 'Practise', desc: 'Five guided questions with hints.' },
  { id: 'challenge', label: 'Challenge', short: 'Challenge', desc: 'About four minutes of problem-solving questions.' },
  { id: 'check', label: 'Check understanding', short: 'Check', desc: 'A short assessment. Feedback comes at the end.' },
  { id: 'master', label: 'Master', short: 'Master', desc: 'Strong results, including a reasoning question without a hint.' },
];

export const STEP_IDS = STEPS.map((s) => s.id);

/** Which session kinds count as having done each step. */
const SESSION_STEP = {
  lesson: 'practise',
  practice: 'practise',
  challenge: 'challenge',
  examstyle: 'challenge',
  topictest: 'check',
};

export function stepForKind(kind) {
  return SESSION_STEP[kind] || null;
}

/** Timestamps of finished sessions per topic and step, built once. */
function sessionStepIndex(state) {
  const idx = {};
  for (const s of state.sessions || []) {
    const step = SESSION_STEP[s.kind];
    if (!step || !s.topic) continue;
    const t = (idx[s.topic] ||= {});
    t[step] = Math.max(t[step] || 0, s.finishedAt || 0) || 1;
  }
  return idx;
}

/**
 * Step status for one topic.
 * Returns {topic, steps: {learn: ts|null, ...}, mastered, started, doneCount, next}
 * where `next` is the first step not yet done (or null once mastered).
 */
export function topicJourney(topicId, state, ctx = {}) {
  const j = state.journey?.[topicId] || {};
  const fromSessions = (ctx.sessionIdx || sessionStepIndex(state))[topicId] || {};
  const m = ctx.mastery?.[topicId] || topicMastery(topicId, state, ctx.byTopic || attemptsByTopic(state));
  const legacyRead = state.lessonsDone?.[topicId] || null;
  const steps = {
    learn: j.learn || legacyRead || null,
    // Older saves recorded one "lesson read" flag for the whole lesson page,
    // which included the worked examples, so it counts for Explore too.
    explore: j.explore || legacyRead || null,
    practise: j.practise || fromSessions.practise || null,
    challenge: j.challenge || fromSessions.challenge || null,
    check: j.check || fromSessions.check || null,
    master: m.category === 'strong' && m.higherOrderOk ? (m.last || 1) : null,
  };
  const mastered = !!steps.master;
  const doneCount = STEP_IDS.filter((id) => steps[id]).length;
  const started = doneCount > 0 || m.n > 0;
  const next = mastered ? null : STEP_IDS.find((id) => id !== 'master' && !steps[id]) || 'master';
  return { topic: topicId, steps, mastered, started, doneCount, next, mastery: m };
}

/** Journeys for every topic, sharing one pass over the saved data. */
export function allJourneys(state, content) {
  const byTopic = attemptsByTopic(state);
  const sessionIdx = sessionStepIndex(state);
  const out = {};
  for (const id of Object.keys(content.topics)) out[id] = topicJourney(id, state, { byTopic, sessionIdx });
  return out;
}

/**
 * Whether a step can be opened from the journey page. Steps open in order;
 * done steps can always be repeated; a mastered topic opens everything.
 * A step also opens once any later step is done (for example a challenge
 * done through the 90-day plan), so earlier steps never look locked behind
 * work the student has already moved past.
 */
export function stepOpen(journey, stepId) {
  if (journey.mastered) return true;
  const i = STEP_IDS.indexOf(stepId);
  if (i <= 0) return true;
  if (STEP_IDS.slice(i - 1).some((id) => journey.steps[id])) return true;
  return false;
}

/** Topic state on the map: 'mastered' | 'current' | 'started' | 'upcoming'. */
export function topicState(journey, currentTopic) {
  if (journey.mastered) return 'mastered';
  if (journey.topic === currentTopic) return 'current';
  return journey.started ? 'started' : 'upcoming';
}

/**
 * The topic to offer under "Continue learning": the last topic the student
 * worked on in the journey if it is not mastered yet, otherwise the most
 * recently practised unmastered topic. Returns null if there is nothing.
 */
export function continueTopic(state, content, journeys = allJourneys(state, content)) {
  const last = state.journeyLast?.topic;
  if (last && journeys[last] && !journeys[last].mastered) return last;
  let best = null;
  let bestTs = 0;
  for (const s of state.sessions || []) {
    if (!s.topic || !SESSION_STEP[s.kind] || !journeys[s.topic] || journeys[s.topic].mastered) continue;
    if ((s.finishedAt || 0) > bestTs) { bestTs = s.finishedAt; best = s.topic; }
  }
  if (best) return best;
  for (const [topic, ts] of Object.entries(state.lessonsDone || {})) {
    if (journeys[topic] && !journeys[topic].mastered && ts > bestTs) { bestTs = ts; best = topic; }
  }
  return best;
}

/** Record that a step was done. Mutates state; only touches `journey`. */
export function markStep(state, topicId, stepId, ts = Date.now()) {
  if (!STEP_IDS.includes(stepId) || stepId === 'master') return;
  state.journey ||= {};
  const j = (state.journey[topicId] ||= {});
  if (!j[stepId]) j[stepId] = ts;
  state.journeyLast = { topic: topicId, ts };
}

/** Remember the topic being worked on without marking anything done. */
export function touchTopic(state, topicId, ts = Date.now()) {
  state.journeyLast = { topic: topicId, ts };
}

/** Per-subject count of mastered topics, for the dashboard. */
export function subjectJourneySummary(content, journeys) {
  return content.subjects.map((s) => {
    const list = s.topics.map((t) => journeys[t.id]);
    return {
      subject: s.id,
      total: list.length,
      mastered: list.filter((j) => j.mastered).length,
      started: list.filter((j) => j.started && !j.mastered).length,
      steps: list.reduce((n, j) => n + j.doneCount, 0),
      maxSteps: list.length * STEP_IDS.length,
    };
  });
}
