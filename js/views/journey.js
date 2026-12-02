// Learning journey: a subject map of topics, and a six-step page per topic.
// Steps open in order on this page only. The 90-day plan, Learn and
// Practise pages stay fully open, so nothing in the plan is ever blocked.

import { h } from '../core/util.js';
import { STEPS, allJourneys, stepOpen, topicState, continueTopic, touchTopic } from '../engine/journey.js';
import { topicBadge } from '../engine/badges.js';
import { categoryChip, subjClass, backLink, subjectChip } from '../components/ui.js';

const STATE_LABEL = { mastered: 'Mastered', current: 'Continue here', started: 'In progress', upcoming: 'Not started yet' };
const STATE_ICON = { mastered: '✓', current: '●', started: '◐', upcoming: '○' };

function stepDots(j) {
  return h('span', { class: 'step-dots', 'aria-label': `${j.doneCount} of ${STEPS.length} steps done` },
    STEPS.map((s) => h('i', { class: j.steps[s.id] ? 'on' : '', title: s.label })));
}

/** One subject's path of topics. Used by the journey page and the Progress page. */
export function journeyMap(ctx, subjectId, journeys = allJourneys(ctx.state, ctx.content)) {
  const { content } = ctx;
  const s = content.subjectById[subjectId];
  const current = continueTopic(ctx.state, content, journeys);
  const strands = [...new Set(s.topics.map((t) => t.strand))];
  const firstUpcoming = s.topics.find((t) => topicState(journeys[t.id], current) === 'upcoming')?.id;
  const wrap = h('div', { class: `journey-map ${subjClass(subjectId)}` });
  for (const strand of strands) {
    wrap.append(h('h3', { class: 'strand' }, strand));
    wrap.append(h('ol', { class: 'jpath' }, s.topics.filter((t) => t.strand === strand).map((t) => {
      const j = journeys[t.id];
      const st = topicState(j, current);
      const badge = j.mastered ? topicBadge(content, t.id) : null;
      return h('li', { class: `jstop ${st}` },
        h('a', { href: `#/journey/${t.id}`, 'aria-label': `${t.name}: ${STATE_LABEL[st]}, ${j.doneCount} of ${STEPS.length} steps done` },
          h('span', { class: 'jicon', 'aria-hidden': 'true' }, badge ? badge.icon : STATE_ICON[st]),
          h('span', { class: 'jbody' },
            h('span', { class: 'jname' }, t.name),
            h('span', { class: 'jmeta' },
              h('span', {}, st === 'upcoming' && t.id === firstUpcoming ? 'Up next' : STATE_LABEL[st]),
              stepDots(j)))));
    })));
  }
  return wrap;
}

export function renderJourney(root, ctx, query) {
  const { content } = ctx;
  const subject = content.subjectById[query.subject] ? query.subject : 'maths';
  const journeys = allJourneys(ctx.state, content);
  root.append(h('div', { class: 'page-head' },
    h('h1', {}, 'My learning journey'),
    h('p', {}, 'Every topic has six steps: Learn, Explore, Practise, Challenge, Check understanding and Master. Go at your own pace — you can repeat any step as often as you like.')));
  root.append(h('div', { class: 'seg', role: 'group', 'aria-label': 'Subject' },
    content.subjects.map((s) => {
      const list = s.topics.map((t) => journeys[t.id]);
      const n = list.filter((j) => j.mastered).length;
      return h('button', { type: 'button', 'aria-pressed': s.id === subject ? 'true' : 'false', onclick: () => ctx.go(`#/journey?subject=${s.id}`) }, `${s.icon} ${s.short} · ${n}/${list.length}`);
    })));
  root.append(h('section', { class: 'section' }, journeyMap(ctx, subject, journeys)));
  root.append(h('p', { class: 'small muted' }, '✓ mastered · ● where you left off · ◐ in progress · ○ not started yet. The dots show the six steps of each topic.'));
}

/** Start the activity behind a step. */
export function stepAction(ctx, topicId, stepId) {
  const t = ctx.content.topics[topicId];
  ctx.store.update((s) => touchTopic(s, topicId));
  if (stepId === 'learn') return ctx.go(`#/learn/${topicId}?step=learn`);
  if (stepId === 'explore') return ctx.go(`#/learn/${topicId}?step=explore`);
  if (stepId === 'practise') return ctx.start('lesson', { topic: topicId, subject: t.subject });
  if (stepId === 'challenge') return ctx.start('challenge', { topic: topicId, subject: t.subject });
  if (stepId === 'check' || stepId === 'master') return ctx.start('topictest', { topic: topicId, subject: t.subject });
  return null;
}

const STEP_BUTTON = { learn: 'Read the lesson', explore: 'Explore the examples', practise: 'Start guided practice', challenge: 'Take the challenge', check: 'Check my understanding', master: 'Try the check again' };
const STEP_AGAIN = { learn: 'Read again', explore: 'Explore again', practise: 'Practise again', challenge: 'Another challenge', check: 'Check again' };

export function renderTopicJourney(root, ctx, topicId) {
  const { content, state } = ctx;
  const t = content.topics[topicId];
  if (!t) { root.append(h('div', { class: 'empty' }, 'Topic not found. ', h('a', { href: '#/journey' }, 'Back to my journey'))); return; }
  const journeys = allJourneys(state, content);
  const j = journeys[topicId];
  const badge = topicBadge(content, topicId);

  root.append(backLink(`#/journey?subject=${t.subject}`, 'My journey'));
  root.append(h('div', { class: 'page-head' },
    h('div', { class: 't-meta' }, subjectChip(content, t.subject), h('span', { class: 'muted' }, t.strand), categoryChip(j.mastery.category)),
    h('h1', {}, t.name),
    h('p', {}, j.mastered
      ? `Mastered — you earned the ${badge.name} badge. Revisit any step to keep it fresh.`
      : `${j.doneCount} of ${STEPS.length} steps done.${j.mastery.n ? ` Mastery so far: ${j.mastery.score}%.` : ''}`)));

  const list = h('ol', { class: `steps ${subjClass(t.subject)}` });
  STEPS.forEach((s, i) => {
    const done = !!j.steps[s.id];
    const open = stepOpen(j, s.id);
    const isNext = j.next === s.id;
    const prev = STEPS[i - 1];
    let action;
    if (s.id === 'master') {
      action = done
        ? h('span', { class: 'chip strong' }, `${badge.icon} ${badge.name}`)
        : open ? h('button', { type: 'button', class: `btn small${isNext ? '' : ' secondary'}`, onclick: () => stepAction(ctx, topicId, 'master') }, STEP_BUTTON.master) : null;
    } else if (open) {
      action = h('button', { type: 'button', class: `btn small${isNext ? '' : ' secondary'}`, onclick: () => stepAction(ctx, topicId, s.id) }, done ? STEP_AGAIN[s.id] : STEP_BUTTON[s.id]);
    }
    list.append(h('li', { class: `step${done ? ' done' : ''}${isNext ? ' next' : ''}${open ? '' : ' locked'}` },
      h('span', { class: 'snum', 'aria-hidden': 'true' }, done ? '✓' : String(i + 1)),
      h('div', { class: 'sbody' },
        h('h3', {}, s.label, done ? h('span', { class: 'sr-only' }, ' (done)') : null),
        h('p', { class: 'small muted' },
          s.id === 'master' && !done ? `Earn the ${badge.icon} ${badge.name} badge: score 80% or more, including a reasoning or application question answered without a hint.`
            : !open ? `Opens after ${prev.label}.` : s.desc)),
      h('div', { class: 'sact' }, action)));
  });
  root.append(list);
  root.append(h('p', { class: 'small muted', style: 'margin-top:1rem' },
    'Checks and mocks are separate from learning: Check understanding gives feedback at the end, like an exam, but it is never timed here.'));
}
