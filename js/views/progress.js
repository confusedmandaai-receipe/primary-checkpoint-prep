import { h, pct, formatDate, isoDate } from '../core/util.js';
import { overview, readiness, weekIndex } from '../engine/analytics.js';
import { allBadges } from '../engine/badges.js';
import { renderGarden } from './garden.js';
import { allJourneys } from '../engine/journey.js';
import { journeyMap } from './journey.js';
import { ring, progressBar, subjClass, categoryChip } from '../components/ui.js';

const TABS = [['overview', 'Learning journey'], ['badges', 'Achievements'], ['garden', 'Progress garden']];

export function renderProgress(root, ctx, query) {
  const { state, content } = ctx;
  const tab = query.tab || 'overview';
  const ov = overview(state, content);
  const rd = readiness(state, content);
  const wk = weekIndex(state.profile.startDate, ctx.today());

  root.append(h('div', { class: 'page-head' }, h('h1', {}, 'Progress'),
    h('p', {}, 'How far you’ve come, topic by topic. There are no rankings here — the only comparison is with your own earlier work.')));

  root.append(h('section', { class: 'grid grid-2' },
    h('div', { class: 'sheet' }, h('h3', {}, 'Exam readiness'),
      h('div', { class: 'readiness' }, ring(rd.score), h('div', {}, h('b', {}, rd.label), h('p', { class: 'small muted', style: 'margin:.2rem 0 0' }, `${rd.mocksTaken} of 3 subjects have a mock result.`))),
      h('div', { style: 'display:grid;gap:.6rem;margin-top:1rem' }, rd.parts.map((p) => p.value == null
        ? h('p', { class: 'small muted', style: 'margin:0' }, `${p.label}: not enough evidence yet`)
        : progressBar(p.value, { label: p.label })))),
    h('div', { class: 'sheet' }, h('h3', {}, 'Weekly reports'),
      h('p', { class: 'small muted' }, 'Questions attempted, accuracy, topic results, repeated mistakes and what to revise next.'),
      h('div', { class: 'btn-row' },
        wk > 0 ? h('a', { class: 'btn', href: `#/reports?week=${wk - 1}` }, `Week ${wk} report`) : null,
        h('a', { class: `btn ${wk > 0 ? 'secondary' : ''}`, href: `#/reports?week=${wk}` }, 'This week so far')))));

  const tabs = h('div', { class: 'seg', role: 'tablist', style: 'margin:1.5rem 0 1rem' });
  for (const [id, label] of TABS) {
    if (id === 'garden' && state.profile.garden === false) continue;
    tabs.append(h('button', { type: 'button', role: 'tab', 'aria-selected': id === tab ? 'true' : 'false', 'aria-pressed': id === tab ? 'true' : 'false', onclick: () => ctx.go(`#/progress?tab=${id}`) }, label));
  }
  root.append(tabs);

  if (tab === 'overview') {
    const journeys = allJourneys(state, content);
    for (const s of content.subjects) {
      const sp = ov.subjects[s.id];
      root.append(h('section', { class: `sheet tabbed ${subjClass(s.id)}`, style: 'margin-bottom:1rem' },
        h('div', { style: 'display:flex;justify-content:space-between;gap:1rem;align-items:center;flex-wrap:wrap' },
          h('h3', { style: 'margin:0' }, `${s.icon} ${s.name}`),
          h('span', { class: 'small muted' }, `${sp.counts.strong} strong · ${sp.counts.developing} developing · ${sp.counts.attention} need attention · ${sp.counts.untested} not assessed`)),
        h('div', { style: 'margin:.8rem 0' }, progressBar(sp.score, { subject: s.id, label: 'Subject mastery' })),
        journeyMap(ctx, s.id, journeys)));
    }
    root.append(h('p', { class: 'small muted' }, '✓ mastered · ● where you left off · ◐ in progress · ○ not started yet. Dots show the six steps: Learn, Explore, Practise, Challenge, Check understanding, Master. A topic is mastered at 80%+ with at least one reasoning or application question right without a hint.'));
  }

  if (tab === 'badges') {
    const { milestones, topics } = allBadges(content);
    const all = [...milestones, ...topics];
    const earned = all.filter((b) => state.badges[b.id]).length;
    root.append(h('p', { class: 'muted' }, `${earned} of ${all.length} earned. Badges are given for understanding, persistence and improvement — never for speed.`),
      h('h3', {}, 'Milestones'),
      h('div', { class: 'badge-grid' }, milestones.map((b) => badgeTile(b, state))));
    for (const s of content.subjects) {
      root.append(h('h3', { style: 'margin-top:1.5rem' }, `${s.icon} ${s.name} topic badges`),
        h('div', { class: 'badge-grid' }, topics.filter((b) => content.topics[b.topic].subject === s.id).map((b) => badgeTile(b, state))));
    }
  }

  if (tab === 'garden') {
    if (state.profile.garden === false) {
      root.append(h('p', { class: 'note' }, 'The progress garden is turned off. ', h('a', { href: '#/settings' }, 'Turn it on in Settings'), ' if you would like it back.'));
    } else renderGarden(root, ctx);
  }
}

function badgeTile(b, state) {
  const got = state.badges[b.id];
  return h('div', { class: `badge${got ? '' : ' locked'}` },
    h('div', { class: 'b-ico', 'aria-hidden': 'true' }, b.icon),
    h('h4', {}, b.name),
    h('p', {}, got ? `Earned ${formatDate(isoDate(new Date(got.awardedAt)))}` : b.desc));
}
