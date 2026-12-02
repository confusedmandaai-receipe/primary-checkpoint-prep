// Progress garden view: one bed per subject, one plant per topic.
import { h } from '../core/util.js';
import { allJourneys } from '../engine/journey.js';
import { plantFor, plantLabel, bedSummary, MAX_LEAVES } from '../engine/garden.js';
import { subjClass } from '../components/ui.js';

const STEM = '#3f7d4f';
const LEAF = '#5aa368';
// Petal colours chosen to stand out against green leaves.
const PETALS = { maths: '#4f86d1', science: '#ef9a3c', english: '#a46cc0' };

/** Inline SVG for a plant. Decorative: the caption carries the meaning. */
export function plantSvg(plant, color) {
  const parts = [];
  const soilY = 60;
  if (plant.stage === 'seed') {
    parts.push(`<ellipse cx="32" cy="${soilY - 1}" rx="4.5" ry="3" fill="#8a6b45"/>`);
    parts.push(`<path d="M32 ${soilY - 3} q1 -5 5 -6" stroke="${STEM}" stroke-width="2" fill="none" stroke-linecap="round"/>`);
  }
  if (plant.stage === 'growing' || plant.stage === 'bloom') {
    const leaves = plant.stage === 'bloom' ? MAX_LEAVES : plant.leaves;
    const top = plant.stage === 'bloom' ? 16 : soilY - 12 - leaves * 7;
    parts.push(`<line x1="32" y1="${soilY}" x2="32" y2="${top}" stroke="${STEM}" stroke-width="3" stroke-linecap="round"/>`);
    for (let i = 0; i < leaves; i++) {
      const y = soilY - 8 - i * 7;
      const right = i % 2 === 1;
      const cx = right ? 39 : 25;
      parts.push(`<ellipse cx="${cx}" cy="${y}" rx="7.5" ry="3.6" fill="${LEAF}" transform="rotate(${right ? -28 : 28} ${cx} ${y})"/>`);
    }
    if (plant.stage === 'bloom') {
      for (const a of [0, 72, 144, 216, 288]) {
        const r = (a - 90) * Math.PI / 180;
        parts.push(`<ellipse cx="${(32 + 7.5 * Math.cos(r)).toFixed(1)}" cy="${(16 + 7.5 * Math.sin(r)).toFixed(1)}" rx="6" ry="6" fill="${color}" opacity=".88"/>`);
      }
      parts.push('<circle cx="32" cy="16" r="4.6" fill="#ffe26a" stroke="#e0b93a" stroke-width="1"/>');
    }
  }
  const pot = '<path d="M16 62 h32 l-4 16 h-24 z" fill="#b98b5e"/><rect x="14" y="58" width="36" height="6" rx="2" fill="#a77a4f"/><ellipse cx="32" cy="60" rx="15" ry="2.2" fill="#6e5136"/>';
  const empty = plant.stage === 'empty' ? ' opacity=".45"' : '';
  return `<svg viewBox="0 0 64 80" aria-hidden="true" focusable="false"><g${empty}>${parts.join('')}${pot}</g></svg>`;
}

export function renderGarden(root, ctx) {
  const { state, content } = ctx;
  const journeys = allJourneys(state, content);
  root.append(h('p', { class: 'muted' },
    'Your own garden — one plant for each topic. Start a topic to plant a seed, every journey step you finish grows a leaf, and when you master the topic it blooms. ',
    h('span', { class: 'small' }, 'You can turn the garden off in Settings.')));
  for (const s of content.subjects) {
    const ids = s.topics.map((t) => t.id);
    const sum = bedSummary(ids, journeys);
    const parts = [sum.bloom && `${sum.bloom} in bloom`, sum.growing && `${sum.growing} growing`, sum.seed && `${sum.seed} seed${sum.seed > 1 ? 's' : ''}`].filter(Boolean);
    root.append(h('section', { class: `garden-bed ${subjClass(s.id)}`, 'aria-labelledby': `bed-${s.id}` },
      h('div', { class: 'bed-head' },
        h('h3', { id: `bed-${s.id}` }, `${s.icon} ${s.name}`),
        h('span', { class: 'small muted' }, parts.length ? parts.join(' · ') : 'Nothing planted yet')),
      h('ul', { class: 'garden' }, s.topics.map((t) => {
        const plant = plantFor(journeys[t.id]);
        const label = plantLabel(plant);
        return h('li', { class: `plant ${plant.stage}` },
          h('a', { href: `#/journey/${t.id}`, 'aria-label': `${t.name}: ${label}. Open the topic journey.` },
            h('span', { class: 'plant-art', html: plantSvg(plant, PETALS[s.id] || s.color) }),
            h('span', { class: 'plant-name' }, t.name),
            h('span', { class: 'plant-state' }, label)));
      }))));
  }
}
