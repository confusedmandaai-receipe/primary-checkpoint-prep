// Story missions: optional adventures whose chapters are short sets of
// original questions. Pure functions of (state, content).
// Progress is read from finished sessions (kind 'mission', with mission and
// chapter ids), so missions add nothing new to the saved state.

import { attemptsByTopic } from './analytics.js';

/** Finished chapter timestamps for one mission: {chapterId: ts}. */
function chaptersDone(state, missionId) {
  const out = {};
  for (const s of state.sessions || []) {
    if (s.kind !== 'mission' || s.mission !== missionId || !s.chapter) continue;
    out[s.chapter] = Math.max(out[s.chapter] || 0, s.finishedAt || 1);
  }
  return out;
}

/**
 * A mission opens once the student has started any of its topics (answered a
 * question on it, or done a journey step), so the story builds on learning.
 */
export function missionUnlocked(mission, state, byTopic = attemptsByTopic(state)) {
  return mission.topics.some((t) => (byTopic[t] || []).length > 0 || Object.keys(state.journey?.[t] || {}).length > 0);
}

/**
 * {mission, unlocked, done: {chapterId: ts}, doneCount, total, complete, next}
 * `next` is the first chapter not yet finished (null when complete).
 */
export function missionProgress(mission, state, byTopic) {
  const done = chaptersDone(state, mission.id);
  const doneCount = mission.chapters.filter((c) => done[c.id]).length;
  const next = mission.chapters.find((c) => !done[c.id]) || null;
  return {
    mission,
    unlocked: missionUnlocked(mission, state, byTopic),
    done,
    doneCount,
    total: mission.chapters.length,
    complete: doneCount === mission.chapters.length,
    next,
  };
}

export function allMissionProgress(state, content) {
  const byTopic = attemptsByTopic(state);
  return (content.missions || []).map((m) => missionProgress(m, state, byTopic));
}

/** Chapters open in order; finished chapters can always be replayed. */
export function chapterOpen(progress, chapterId) {
  if (!progress.unlocked) return false;
  const i = progress.mission.chapters.findIndex((c) => c.id === chapterId);
  if (i < 0) return false;
  if (i === 0 || progress.done[chapterId]) return true;
  return !!progress.done[progress.mission.chapters[i - 1].id];
}

export function findChapter(content, missionId, chapterId) {
  const m = content.missionById?.[missionId];
  const c = m?.chapters.find((x) => x.id === chapterId);
  return m && c ? { mission: m, chapter: c } : null;
}
