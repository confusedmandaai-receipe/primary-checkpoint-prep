// Story missions: an optional list of adventures and a page per mission.
import { h } from '../core/util.js';
import { allMissionProgress, missionProgress, chapterOpen } from '../engine/missions.js';
import { subjClass, backLink, subjectChip } from '../components/ui.js';

function topicNames(ctx, m) {
  return m.topics.map((t) => ctx.content.topics[t]?.name).filter(Boolean);
}

export function startChapter(ctx, missionId, chapterId) {
  ctx.start('mission', { mission: missionId, chapter: chapterId });
}

export function renderMissions(root, ctx) {
  const list = allMissionProgress(ctx.state, ctx.content);
  root.append(h('div', { class: 'page-head' },
    h('h1', {}, 'Story missions'),
    h('p', {}, 'Optional adventures that use what you have learned. Each chapter is a short scene and a couple of questions. Wrong answers never end the story — you get a hint and another go.')));
  if (!list.length) { root.append(h('div', { class: 'empty' }, 'No missions are available yet.')); return; }
  root.append(h('div', { class: 'mission-grid' }, list.map((p) => {
    const m = p.mission;
    const status = !p.unlocked ? 'Locked' : p.complete ? 'Complete' : p.doneCount ? `Chapter ${p.doneCount + 1} of ${p.total}` : `${p.total} chapters`;
    return h('a', { class: `mission-card ${subjClass(m.subject)}${p.unlocked ? '' : ' locked'}${p.complete ? ' complete' : ''}`, href: `#/missions/${m.id}` },
      h('span', { class: 'm-icon', 'aria-hidden': 'true' }, m.icon),
      h('span', { class: 'm-body' },
        h('span', { class: 'm-top' }, subjectChip(ctx.content, m.subject), h('span', { class: 'small muted' }, status)),
        h('span', { class: 'm-title' }, m.title),
        h('span', { class: 'small' }, p.unlocked ? m.blurb : `Opens when you start ${topicNames(ctx, m).slice(0, 2).join(' or ')}.`),
        h('span', { class: 'chapter-dots', 'aria-hidden': 'true' }, m.chapters.map((c) => h('i', { class: p.done[c.id] ? 'on' : '' })))));
  })));
}

export function renderMission(root, ctx, missionId) {
  const { content, state } = ctx;
  const m = content.missionById?.[missionId];
  if (!m) { root.append(h('div', { class: 'empty' }, 'Mission not found. ', h('a', { href: '#/missions' }, 'All missions'))); return; }
  const p = missionProgress(m, state);

  root.append(backLink('#/missions', 'All missions'));
  root.append(h('div', { class: `page-head mission-head ${subjClass(m.subject)}` },
    h('div', { class: 't-meta' }, subjectChip(content, m.subject), h('span', { class: 'muted small' }, `Practises: ${topicNames(ctx, m).join(', ')}`)),
    h('h1', {}, h('span', { 'aria-hidden': 'true' }, `${m.icon} `), m.title),
    h('p', { class: 'story' }, m.intro)));

  if (!p.unlocked) {
    root.append(h('p', { class: 'note' }, `This mission opens once you have started ${topicNames(ctx, m).join(' or ')}. `,
      h('a', { href: `#/journey/${m.topics[0]}` }, `Start ${content.topics[m.topics[0]].name}`)));
  }

  root.append(h('ol', { class: `steps chapters ${subjClass(m.subject)}` }, m.chapters.map((c, i) => {
    const done = !!p.done[c.id];
    const open = chapterOpen(p, c.id);
    const isNext = p.unlocked && p.next?.id === c.id;
    return h('li', { class: `step${done ? ' done' : ''}${isNext ? ' next' : ''}${open ? '' : ' locked'}` },
      h('span', { class: 'snum', 'aria-hidden': 'true' }, done ? '✓' : String(i + 1)),
      h('div', { class: 'sbody' },
        h('h3', {}, `Chapter ${i + 1}: ${c.title}`, done ? h('span', { class: 'sr-only' }, ' (finished)') : null),
        h('p', { class: 'small muted' }, open ? `${c.questions.length} questions` : p.unlocked ? `Opens after chapter ${i}.` : 'Locked')),
      h('div', { class: 'sact' }, open
        ? h('button', { type: 'button', class: `btn small${isNext ? '' : ' secondary'}`, onclick: () => startChapter(ctx, m.id, c.id) }, done ? 'Play again' : i === 0 && !p.doneCount ? 'Start the mission' : 'Play chapter')
        : null));
  })));

  const notes = m.chapters.filter((c) => p.done[c.id]);
  if (notes.length) {
    root.append(h('section', { class: 'section case-file' },
      h('h2', {}, '📁 Case file'),
      h('p', { class: 'small muted' }, 'What you found out in each chapter — handy for revision.'),
      h('ol', {}, notes.map((c) => h('li', {}, h('b', {}, `${c.title}: `), c.caseNote)))));
  }
  if (p.complete) {
    root.append(h('section', { class: 'note mission-end' }, h('h3', {}, 'Mission complete'), h('p', {}, m.ending)));
  }
}
