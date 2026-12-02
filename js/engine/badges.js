// Mastery badges and weekly achievements. Awarded for understanding and
// consistency only — never for speed, and nothing is ranked against others.

import { overview, weeklyReport, weekIndex, readiness } from './analytics.js';
import { isoDate, pct } from '../core/util.js';
import { allJourneys, STEP_IDS } from './journey.js';
import { missionProgress } from './missions.js';

export const MILESTONES = [
  { id: 'diag-all', icon: '🧭', name: 'Starting point', desc: 'Finished the diagnostic in all three subjects.', test: (s) => ['maths', 'science', 'english'].every((x) => s.diagnostics[x]) },
  { id: 'fix-10', icon: '🔧', name: 'Mistake fixer', desc: 'Corrected 10 earlier mistakes.', test: (s) => (s.stats.mistakesCorrected || 0) >= 10 },
  { id: 'fix-40', icon: '🛠️', name: 'Mistake master', desc: 'Corrected 40 earlier mistakes.', test: (s) => (s.stats.mistakesCorrected || 0) >= 40 },
  { id: 'mock-1', icon: '📝', name: 'First mock', desc: 'Completed a timed mock examination.', test: (s) => s.sessions.some((x) => x.kind === 'mock') },
  { id: 'mock-all', icon: '🎓', name: 'Full set', desc: 'Completed a mock in every subject.', test: (s) => ['maths', 'science', 'english'].every((sub) => s.sessions.some((x) => x.kind === 'mock' && x.subject === sub)) },
  { id: 'writer-3', icon: '✍️', name: 'Practised writer', desc: 'Completed three structured writing tasks.', test: (s) => s.writing.length >= 3 },
  { id: 'reasoner', icon: '🧠', name: 'Clear reasoner', desc: 'Answered 25 reasoning questions correctly without hints.', test: (s) => s.attempts.filter((a) => a.sk === 'reasoning' && a.ok && !a.hint).length >= 25 },
];

/** Topic mastery badge: Strong category including unaided higher-order success. */
export function topicBadgeEarned(m) {
  return m.category === 'strong' && m.higherOrderOk;
}

/** Display details for a topic mastery badge. Falls back to the original wording. */
export function topicBadge(content, topicId) {
  const t = content.topics[topicId];
  const named = content.badges?.topicBadges?.[topicId];
  return {
    id: `topic:${topicId}`,
    icon: named?.icon || '🏅',
    name: named?.name || `${t.name} mastered`,
    desc: named ? `Mastered ${t.name}: strong results including reasoning or application questions.` : 'Strong results including reasoning or application questions.',
    topic: topicId,
  };
}

// Topic-focused session kinds, grouped so that like is compared with like.
const IMPROVE_GROUP = { lesson: 'guided', practice: 'practice', examstyle: 'challenge', challenge: 'challenge', topictest: 'check' };

/** Rules for the milestone badges listed in data/badges.json. None of them reward speed. */
export const RULES = {
  /** A topic is mastered now after an earlier topic session scored under half. */
  persistence(state, content, ov) {
    return state.sessions.some((s) => s.topic && IMPROVE_GROUP[s.kind] && s.total && s.score / s.total < 0.5
      && ov.mastery[s.topic] && topicBadgeEarned(ov.mastery[s.topic]));
  },
  /** A later session on the same topic and activity scored `min` points more than an earlier one. */
  improvement(state, content, ov, b) {
    const min = b.min || 30;
    const lowest = {};
    const list = state.sessions.filter((s) => s.topic && IMPROVE_GROUP[s.kind] && s.total).sort((a, b2) => (a.finishedAt || 0) - (b2.finishedAt || 0));
    for (const s of list) {
      const key = `${s.topic}|${IMPROVE_GROUP[s.kind]}`;
      const p = pct(s.score, s.total);
      if (lowest[key] != null && p - lowest[key] >= min) return true;
      lowest[key] = Math.min(lowest[key] ?? 101, p);
    }
    return false;
  },
  /** All five activity steps done in `min` topics. */
  journeyComplete(state, content, ov, b) {
    const js = allJourneys(state, content);
    return Object.values(js).filter((j) => STEP_IDS.every((id) => id === 'master' || j.steps[id])).length >= (b.min || 1);
  },
  checkpointReady(state, content) {
    return readiness(state, content).label === 'Exam-ready';
  },
  /** Every chapter of one story mission finished. */
  missionComplete(state, content, ov, b) {
    const m = content.missionById?.[b.mission];
    return !!m && missionProgress(m, state).complete;
  },
};

/** One badge per story mission, from data/missions.json. */
export function missionBadges(content) {
  return (content.missions || []).filter((m) => m.badge).map((m) => ({
    id: `mission:${m.id}`, rule: 'missionComplete', mission: m.id,
    icon: m.badge.icon, name: m.badge.name, desc: m.badge.desc,
  }));
}

/** Milestones from data/badges.json and the story missions whose rule exists in this version of the code. */
export function extraMilestones(content) {
  return [...(content.badges?.milestones || []), ...missionBadges(content)].filter((b) => b && b.id && RULES[b.rule]);
}

/** Display details for any badge id, or null if this version does not know it. */
export function badgeById(content, id) {
  if (id.startsWith('topic:')) return content.topics[id.slice(6)] ? topicBadge(content, id.slice(6)) : null;
  return extraMilestones(content).find((b) => b.id === id) || MILESTONES.find((b) => b.id === id) || null;
}

/** Every badge that can be earned, grouped for the achievements page. */
export function allBadges(content) {
  return {
    milestones: [...MILESTONES, ...extraMilestones(content)],
    topics: Object.keys(content.topics).map((id) => topicBadge(content, id)),
  };
}

/** Returns newly awarded badges and records them in state. Never removes a badge. */
export function awardBadges(state, content) {
  const ov = overview(state, content);
  const fresh = [];
  for (const [topic, m] of Object.entries(ov.mastery)) {
    const id = `topic:${topic}`;
    if (!state.badges[id] && topicBadgeEarned(m)) {
      state.badges[id] = { awardedAt: Date.now() };
      fresh.push(topicBadge(content, topic));
    }
  }
  for (const b of extraMilestones(content)) {
    if (state.badges[b.id]) continue;
    let ok = false;
    try { ok = RULES[b.rule](state, content, ov, b); } catch (e) { console.warn('Badge rule failed', b.id, e); }
    if (ok) {
      state.badges[b.id] = { awardedAt: Date.now() };
      fresh.push(b);
    }
  }
  for (const b of MILESTONES) {
    if (!state.badges[b.id] && b.test(state)) {
      state.badges[b.id] = { awardedAt: Date.now() };
      fresh.push(b);
    }
  }
  return fresh;
}

/** Achievements celebrate improvement and consistency within one week. */
export function weeklyAchievements(state, content, k) {
  const r = weeklyReport(state, content, k);
  const out = [];
  if (r.studyDays >= 5) out.push({ icon: '📅', text: `Studied on ${r.studyDays} of 7 days` });
  else if (r.studyDays >= 3) out.push({ icon: '📅', text: `Studied on ${r.studyDays} days — steady work` });
  if (r.change != null && r.change >= 5) out.push({ icon: '📈', text: `Accuracy up ${r.change} points on last week` });
  const corrected = state.attempts.filter((a) => a.mode === 'review' && a.ok && weekIndex(state.profile.startDate, isoDate(new Date(a.ts))) === k).length;
  if (corrected >= 5) out.push({ icon: '🔧', text: `Fixed ${corrected} earlier mistakes` });
  const badgesThisWeek = Object.entries(state.badges).filter(([id, b]) => id.startsWith('topic:') && weekIndex(state.profile.startDate, isoDate(new Date(b.awardedAt))) === k).length;
  if (badgesThisWeek) out.push({ icon: '🏅', text: `${badgesThisWeek} topic${badgesThisWeek > 1 ? 's' : ''} mastered` });
  if (r.mocksThisWeek) out.push({ icon: '📝', text: `Completed ${r.mocksThisWeek} mock${r.mocksThisWeek > 1 ? 's' : ''} under exam conditions` });
  return out;
}

/** Garden growth stage 0–4 for a topic, from its mastery score. */
export function growthStage(m) {
  if (m.n === 0) return 0;
  if (m.score < 30) return 1;
  if (m.score < 55) return 2;
  if (m.score < 80) return 3;
  return 4;
}
