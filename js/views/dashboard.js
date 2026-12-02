import { h, formatDate, addDays, daysBetween, minutesLabel, sum, isoDate } from '../core/util.js';
import { overview, readiness } from '../engine/analytics.js';
import { stageBoundaries, stageForDate, countdown, upcomingEvents, scheduledEvent, examSchedule, lastExamDate } from '../engine/planner.js';
import { progressBar, ring, subjClass } from '../components/ui.js';
import { taskList, TASK_ICON } from '../components/tasks.js';
import { dueQuestions } from '../engine/srs.js';
import { active } from '../app.js';
import { allJourneys, continueTopic, subjectJourneySummary, STEPS } from '../engine/journey.js';
import { badgeById } from '../engine/badges.js';
import { stepAction } from './journey.js';

const STEP_VERB = { learn: 'Read the lesson', explore: 'Explore the examples', practise: 'Guided practice', challenge: 'Topic challenge', check: 'Check understanding', master: 'Check understanding' };

function card(cls, title, ...body) {
  return h('section', { class: `hcard ${cls}` }, h('h2', {}, title), ...body);
}

/** The six home cards: continue, journey, challenge, explore, achievements, checkpoint. */
function homeCards(ctx, { next, inProgress, rd }) {
  const { state, content } = ctx;
  const today = ctx.today();
  const journeys = allJourneys(state, content);
  const cards = h('div', { class: 'home-cards' });

  // 1. Continue learning: one click back to exactly where the student was.
  const topic = continueTopic(state, content, journeys);
  if (inProgress) {
    cards.append(card('continue', 'Continue learning',
      h('p', {}, h('b', {}, inProgress.spec.title), h('br'), h('span', { class: 'small' }, 'You were part-way through this.')),
      h('button', { class: 'btn', onclick: () => ctx.go('#/quiz') }, 'Carry on')));
  } else if (topic) {
    const j = journeys[topic];
    const t = content.topics[topic];
    const step = STEPS.find((x) => x.id === j.next);
    cards.append(card('continue', 'Continue learning',
      h('p', {}, h('b', {}, t.name), h('br'), h('span', { class: 'small' }, `Next: ${step.label} · ${j.doneCount} of ${STEPS.length} steps done`)),
      h('button', { class: 'btn', onclick: () => stepAction(ctx, topic, step.id) }, STEP_VERB[step.id])));
  } else if (next) {
    cards.append(card('continue', 'Continue learning',
      h('p', {}, h('b', {}, next.title), h('br'), h('span', { class: 'small' }, 'First activity in today’s plan.')),
      h('button', { class: 'btn', onclick: () => ctx.startTask(next.id) }, 'Start')));
  } else {
    cards.append(card('continue', 'Continue learning',
      h('p', {}, 'Pick any topic to begin its six steps.'),
      h('a', { class: 'btn', href: '#/journey' }, 'Choose a topic')));
  }

  // 2. My learning journey
  const sums = subjectJourneySummary(content, journeys);
  cards.append(card('journey', 'My learning journey',
    h('div', { class: 'mini-bars' }, sums.map((x) => {
      const s = content.subjectById[x.subject];
      return h('a', { href: `#/journey?subject=${s.id}`, class: subjClass(s.id) },
        h('span', { class: 'metric small' }, h('span', {}, `${s.icon} ${s.short}`), h('span', {}, `${x.mastered}/${x.total} mastered`)),
        h('span', { class: 'bar', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.round((x.steps / x.maxSteps) * 100)}%` })));
    })),
    h('p', { class: 'small card-links' },
      h('a', { href: '#/journey' }, 'Open my journey'),
      state.profile.garden !== false ? h('a', { href: '#/progress?tab=garden' }, '🌱 My garden') : null)));

  // 3. Today's challenge — optional, never a streak.
  const doneToday = state.sessions.some((x) => x.kind === 'mini' && x.finishedAt && isoDate(new Date(x.finishedAt)) === today);
  cards.append(card('challenge', 'Today’s challenge',
    h('p', { class: 'small' }, doneToday ? '✓ Done today. Try another if you enjoyed it.' : 'Optional · about 3 minutes. Four questions from topics you have been learning.'),
    h('button', { class: 'btn secondary', onclick: () => ctx.start('mini') }, doneToday ? 'Another challenge' : 'Try the challenge')));

  // 4. Explore & discover: a different worked-example topic each day.
  const topicIds = Object.keys(content.lessons);
  const pick = topicIds[(Number(today.replace(/-/g, '')) % topicIds.length + topicIds.length) % topicIds.length];
  cards.append(card('explore', 'Explore & discover',
    h('ul', { class: 'link-list' },
      content.missions?.length ? h('li', {}, h('a', { href: '#/missions' }, '📖 Story missions')) : null,
      pick ? h('li', {}, h('a', { href: `#/learn/${pick}?step=explore` }, `Worked examples: ${content.topics[pick].name}`)) : null,
      h('li', {}, h('a', { href: '#/practice/command-words' }, 'Command words: what the question wants')),
      h('li', {}, h('a', { href: '#/practice/writing' }, 'Writing studio')))));

  // 5. My achievements
  const earned = Object.entries(state.badges).sort((a, b) => b[1].awardedAt - a[1].awardedAt).map(([id]) => badgeById(content, id)).filter(Boolean);
  cards.append(card('achieve', 'My achievements',
    earned.length
      ? h('p', {}, h('span', { class: 'badge-row', 'aria-hidden': 'true' }, earned.slice(0, 4).map((b) => h('span', { title: b.name }, b.icon))), h('br'),
        h('span', { class: 'small' }, `${earned.length} badge${earned.length === 1 ? '' : 's'} · latest: ${earned[0].name}`))
      : h('p', { class: 'small' }, 'Badges are earned for understanding, persistence and improvement — never for speed.'),
    h('a', { class: 'small', href: '#/progress?tab=badges' }, 'See my achievements')));

  // 6. Checkpoint practice — kept separate from learning.
  const mock = upcomingEvents(state.profile, today, 30).find((e) => e.type === 'mock');
  cards.append(card('checkpoint', 'Checkpoint practice',
    h('p', { class: 'small' }, `Readiness: `, h('b', {}, rd.label), mock ? h('span', {}, ` · next mock ${mock.date === today ? 'today' : formatDate(mock.date)}`) : null),
    h('a', { class: 'btn secondary', href: '#/exams' }, 'Exams and mocks')));
  return cards;
}

function journeyStrip(ctx) {
  const { profile } = ctx.state;
  const today = ctx.today();
  const cd = countdown(profile, today);
  const b = stageBoundaries(profile);
  const stage = stageForDate(profile, today, ctx.state);
  const last = lastExamDate(profile);
  const exams = examSchedule(profile);
  const examOn = (iso) => exams.filter((x) => x.date === iso).map((x) => ctx.content.subjectById[x.subject].short);
  const total = Math.max(1, daysBetween(profile.startDate, last));
  const studied = new Set(ctx.state.attempts.map((a) => new Date(a.ts).toDateString()));
  const dots = h('div', { class: 'dots', style: `--n:${total + 1}`, 'aria-hidden': 'true' });
  for (let i = 0; i <= total; i++) {
    const iso = addDays(profile.startDate, i);
    const ev = scheduledEvent(profile, iso);
    const ex = examOn(iso);
    const cls = [iso < today ? 'past' : '', iso < today && studied.has(new Date(iso + 'T12:00').toDateString()) ? 'done' : '', ev ? 'ev' : '', iso === today ? 'today' : '', ex.length ? 'exam' : ''].join(' ');
    dots.append(h('i', { class: cls, title: `${formatDate(iso)}${ev ? ` — ${ev.type === 'mock' ? 'mock exam' : 'weekly check'}` : ''}${ex.length ? ` — ${ex.join(' & ')} exam` : ''}` }));
  }
  const stages = h('div', { class: 'stages', style: `grid-template-columns:${b.map((s) => Math.max(1, daysBetween(s.from, s.to) + 1)).join('fr ')}fr` },
    b.map((s) => h('span', { class: s.id === stage.id ? 'current' : '' }, s.short)));
  const nx = cd.next ? ctx.content.subjectById[cd.next.subject].name : null;
  const label = !cd.next ? 'All exams finished' : cd.daysLeft > 0 ? `${cd.daysLeft} day${cd.daysLeft === 1 ? '' : 's'} to ${nx}` : `${nx} exam today — good luck!`;
  return h('section', { class: 'journey-strip', 'aria-label': 'Your 90-day journey' },
    h('div', { class: 'journey-head' },
      h('div', {}, h('div', { class: 'day' }, `Day ${cd.dayNumber} of ${total}`), h('div', { class: 'muted small' }, `Stage ${stage.id}: ${stage.name}`)),
      h('div', { class: 'muted small', style: 'text-align:right' }, h('b', { style: 'color:var(--ink)' }, label), h('br'),
        exams.map((x, i) => [i ? h('br') : null, `${ctx.content.subjectById[x.subject].short}: ${formatDate(x.date, { weekday: 'short', day: 'numeric', month: 'short' })}`]))),
    dots, stages,
    h('p', { class: 'small muted', style: 'margin:.6rem 0 0' }, stage.desc));
}

export function renderDashboard(root, ctx) {
  const { state, content } = ctx;
  const today = ctx.today();
  const plan = state.plans[today];
  const ov = overview(state, content);
  const rd = readiness(state, content);
  const tasks = plan?.tasks || [];
  const next = tasks.find((t) => t.status === 'todo' && !t.optional && t.type !== 'rest');
  const required = tasks.filter((t) => !t.optional && t.type !== 'rest');
  const doneCount = required.filter((t) => t.status === 'done').length;
  const minutesLeft = sum(required.filter((t) => t.status === 'todo'), (t) => t.minutes);
  const inProgress = active.get();

  root.append(h('div', { class: 'hello' },
    h('div', {}, h('p', { class: 'muted', style: 'margin:0' }, formatDate(today, { weekday: 'long', day: 'numeric', month: 'long' })), h('h1', {}, `Hello, ${state.profile.name}`))));

  if (inProgress) {
    root.append(h('div', { class: 'note', style: 'margin-bottom:1rem' },
      h('p', {}, h('b', {}, `You have “${inProgress.spec.title}” in progress.`), inProgress.spec.kind === 'mock' ? ' The timer kept running while you were away.' : ''),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn small', onclick: () => ctx.go('#/quiz') }, 'Carry on'),
        h('button', { class: 'btn ghost small', onclick: () => { active.clear(); ctx.refresh(); } }, 'Discard this attempt'))));
  }

  root.append(homeCards(ctx, { next, inProgress, rd }));
  root.append(journeyStrip(ctx));

  const left = h('div', {});
  if (next) {
    left.append(h('section', { class: 'next-up', style: 'margin-top:1.5rem' },
      h('div', { class: 'why' }, `${TASK_ICON[next.type]} Recommended next · ${next.why}`),
      h('h2', {}, next.title),
      h('p', {}, `${minutesLabel(next.minutes)}. ${doneCount ? `${doneCount} of ${required.length} done today.` : `Today’s plan: ${required.length} activit${required.length === 1 ? 'y' : 'ies'}, about ${minutesLabel(minutesLeft)}.`}`),
      h('button', { class: 'btn', onclick: () => ctx.startTask(next.id) }, 'Start')));
  } else if (required.length) {
    left.append(h('section', { class: 'next-up', style: 'margin-top:1.5rem' },
      h('div', { class: 'why' }, '✓ Today’s plan is complete'),
      h('h2', {}, 'Well done — that’s today’s work finished.'),
      h('p', {}, 'Rest is part of the plan. If you want a little more, try an optional activity below or a 3-minute challenge.'),
      h('button', { class: 'btn', onclick: () => ctx.start('mini') }, '3-minute challenge')));
  }
  left.append(h('section', { class: 'section' },
    h('h2', {}, 'Today’s plan', h('a', { href: '#/plan' }, 'Full plan')),
    plan?.light ? h('p', { class: 'note small' }, 'Today’s plan is shorter than usual. Finishing a small plan every day works better than skipping a long one — it will grow again as more days get finished.') : null,
    tasks.length ? taskList(ctx, tasks) : h('div', { class: 'empty' }, 'No plan for today.'),
    state.backlog.length ? h('p', { class: 'small muted' }, `${state.backlog.length} rescheduled activit${state.backlog.length === 1 ? 'y is' : 'ies are'} waiting. `, h('a', { href: '#/plan' }, 'Choose when to do them')) : null));

  const right = h('div', {});
  right.append(h('section', { class: 'section sheet' },
    h('h2', {}, 'Exam readiness'),
    h('div', { class: 'readiness' },
      ring(rd.score, { label: `Readiness ${rd.score} out of 100` }),
      h('div', {}, h('h3', { style: 'margin:0' }, rd.label),
        h('p', { class: 'small muted', style: 'margin:.3rem 0 0' },
          rd.missing.includes('exam') ? 'Readiness also needs timed mock results — these come in the exam practice stage.' : 'Based on topic mastery, reasoning questions and timed mocks.'))),
    h('div', { style: 'margin-top:1rem;display:grid;gap:.8rem' },
      content.subjects.map((s) => progressBar(ov.subjects[s.id].score, { label: `${s.icon} ${s.name}`, subject: s.id })))),
  );
  right.append(h('section', { class: 'kv' },
    h('div', {}, h('b', {}, `${ov.mastered}`), h('span', {}, `of ${ov.totalTopics} topics mastered`)),
    h('div', {}, h('b', {}, `${ov.needRevision}`), h('span', {}, 'topics to revise')),
    h('div', {}, h('b', {}, `${Math.min(10, dueQuestions(state.srs, today).length)}`), h('span', {}, 'mistakes due for review today'))));

  const events = upcomingEvents(state.profile, today, 21).slice(0, 5);
  right.append(h('section', { class: 'section' },
    h('h3', {}, 'Coming up'),
    h('ul', { class: 'list' }, events.map((e) => h('li', {},
      h('span', { 'aria-hidden': 'true' }, e.type === 'mock' ? '📝' : e.type === 'weekly' ? '📊' : '🎓'),
      h('div', { class: 'grow' }, h('b', {}, e.type === 'mock' ? `${content.subjectById[e.subject].name} mock exam` : e.type === 'weekly' ? 'Weekly check' : `Checkpoint ${content.subjectById[e.subject].name} exam`),
        h('div', { class: 'small muted' }, e.date === today ? 'Today' : formatDate(e.date))))))));

  const diagMissing = content.subjects.filter((s) => !state.diagnostics[s.id]);
  if (diagMissing.length && diagMissing.length < 3) {
    right.append(h('p', { class: 'note small' }, `Diagnostic still to do: ${diagMissing.map((s) => s.name).join(', ')}. `, h('a', { href: '#/diagnostic' }, 'Open diagnostics')));
  }
  root.append(h('div', { class: 'split' }, left, right));
}
