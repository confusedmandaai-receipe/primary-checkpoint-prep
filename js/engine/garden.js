// Personal progress garden: one plant per topic, grown from the learning journey.
//   not started      → empty pot
//   topic started    → a seed is planted
//   each step done   → one more leaf (Learn, Explore, Practise, Challenge, Check)
//   topic mastered   → the plant blooms
// Pure functions of the journey; nothing extra is saved, so every student's
// garden reflects the work they have already done. Never compared with anyone.

export const LEAF_STEPS = ['learn', 'explore', 'practise', 'challenge', 'check'];
export const MAX_LEAVES = LEAF_STEPS.length;

/** Plant for one topic journey: {stage: 'empty'|'seed'|'growing'|'bloom', leaves}. */
export function plantFor(journey) {
  const leaves = LEAF_STEPS.filter((id) => journey.steps[id]).length;
  let stage;
  if (journey.mastered) stage = 'bloom';
  else if (leaves > 0) stage = 'growing';
  else if (journey.started) stage = 'seed';
  else stage = 'empty';
  return { stage, leaves };
}

const STAGE_RANK = { empty: 0, seed: 1, growing: 2, bloom: 3 };

/** Short description of a plant for captions and screen readers. */
export function plantLabel(plant) {
  if (plant.stage === 'bloom') return 'In bloom — mastered';
  if (plant.stage === 'growing') return `${plant.leaves} of ${MAX_LEAVES} leaves`;
  if (plant.stage === 'seed') return 'Seed planted';
  return 'Not planted yet';
}

/** What changed between two plants, as a friendly sentence, or null if nothing grew. */
export function growthMessage(before, after, topicName) {
  if (!before || !after) return null;
  if (after.stage === 'bloom' && before.stage !== 'bloom') return { icon: '🌸', text: `Your ${topicName} plant is in bloom!` };
  if (after.leaves > before.leaves) {
    const n = after.leaves - before.leaves;
    return { icon: '🌿', text: `Your ${topicName} plant grew ${n === 1 ? 'a new leaf' : `${n} new leaves`} (${after.leaves} of ${MAX_LEAVES}).` };
  }
  if (STAGE_RANK[after.stage] > STAGE_RANK[before.stage] && after.stage === 'seed') return { icon: '🌱', text: `You planted a seed for ${topicName}.` };
  return null;
}

/** Counts for one subject's bed: {bloom, growing, seed, empty, total}. */
export function bedSummary(topicIds, journeys) {
  const out = { bloom: 0, growing: 0, seed: 0, empty: 0, total: topicIds.length };
  for (const id of topicIds) out[plantFor(journeys[id]).stage]++;
  return out;
}
