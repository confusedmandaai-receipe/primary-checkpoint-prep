// Loads the JSON content (curriculum, question banks, lessons) and indexes it.
// `buildContent` is pure so the engine can be tested in Node with the same data.

const FILES = {
  curriculum: 'data/curriculum.json',
  qMaths: 'data/questions/maths.json',
  qScience: 'data/questions/science.json',
  qEnglish: 'data/questions/english.json',
  lMaths: 'data/lessons/maths.json',
  lScience: 'data/lessons/science.json',
  lEnglish: 'data/lessons/english.json',
  passages: 'data/passages.json',
  writing: 'data/writing.json',
  commandWords: 'data/command-words.json',
};

// Optional files: the site still works (with plainer badge names) if these fail to load.
const OPTIONAL = {
  badges: 'data/badges.json',
  missions: 'data/missions.json',
};

export function buildContent(raw) {
  const curriculum = raw.curriculum;
  const subjects = curriculum.subjects;
  const topics = {};
  for (const s of subjects) for (const t of s.topics) topics[t.id] = { ...t, subject: s.id };
  // Story-mission questions use their own 'mission' pool, so practice sets,
  // diagnostics and mocks (which pick by pool) never include them.
  const missionQuestions = Array.isArray(raw.missions?.questions) ? raw.missions.questions : [];
  const missions = Array.isArray(raw.missions?.missions) ? raw.missions.missions : [];
  const questions = [
    ...raw.qMaths.questions,
    ...raw.qScience.questions,
    ...raw.qEnglish.questions,
    ...missionQuestions,
  ];
  const qById = Object.fromEntries(questions.map((q) => [q.id, q]));
  const lessons = {};
  for (const l of [...raw.lMaths.lessons, ...raw.lScience.lessons, ...raw.lEnglish.lessons]) lessons[l.topic] = l;
  const passages = Object.fromEntries(raw.passages.passages.map((p) => [p.id, p]));
  return {
    curriculum,
    subjects,
    subjectById: Object.fromEntries(subjects.map((s) => [s.id, s])),
    topics,
    questions,
    qById,
    lessons,
    passages,
    writing: raw.writing.tasks,
    commandWords: raw.commandWords.words,
    missions,
    missionById: Object.fromEntries(missions.map((m) => [m.id, m])),
    badges: {
      topicBadges: raw.badges?.topicBadges || {},
      milestones: Array.isArray(raw.badges?.milestones) ? raw.badges.milestones : [],
    },
  };
}

export async function loadContent(base = '') {
  const entries = await Promise.all(
    Object.entries(FILES).map(async ([k, path]) => {
      const res = await fetch(base + path, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
      return [k, await res.json()];
    })
  );
  const optional = await Promise.all(
    Object.entries(OPTIONAL).map(async ([k, path]) => {
      try {
        const res = await fetch(base + path, { cache: 'no-cache' });
        return [k, res.ok ? await res.json() : null];
      } catch {
        return [k, null];
      }
    })
  );
  return buildContent(Object.fromEntries([...entries, ...optional]));
}
