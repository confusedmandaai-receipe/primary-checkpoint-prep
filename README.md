# Checkpoint Prep: a 90-day Cambridge Primary Checkpoint plan

A personal study coach for Cambridge Primary Checkpoint **Mathematics (0096)**, **Science (0097)** and **English (0058)**. It is a static site: HTML, CSS and plain JavaScript, with JSON question banks and progress saved in LocalStorage. It runs on GitHub Pages and needs no build step.

## What it does

| Stage | What happens |
|---|---|
| 1. Diagnose | One diagnostic per subject. Each topic is marked **Strong**, **Developing** or **Needs attention**, and the site builds a priority list. |
| 2. Understand | Lessons for weak topics: the key idea, a visual, worked examples revealed step by step, common mistakes, then guided practice with hints. |
| 3. Practise | Exam-style and mixed-topic sets, command-word practice, structured writing, and mistakes coming back for spaced review. |
| 4. Get ready | Timed mocks every other day and targeted revision. No big new topics. |

- **Separate exam dates per subject.** Each subject's revision ends on its own exam day, the day before each exam is light, and the plan carries on for the subjects still to come.
- **Adapts to the student.** If most of last week's plan went unfinished, the plan gets shorter, starts with a quick-win warm-up and offers half-length mocks. Missed mocks come back as catch-ups, weak topics take turns, and the student can swap a topic.
- **Daily planner.** Each day's plan fits the student's daily study time. Weaker subjects get more time and all three stay balanced. Missed tasks move to a short "rescheduled" list instead of piling up, and "Later" pushes a task to another day.
- **Weekly report.** Shows questions attempted, accuracy, subject and topic results, repeated mistakes and improvement on earlier weeks. Its focus topics are fed into the next week's plan automatically.
- **Mock centre.** Kept separate from practice and uses its own bank of mock-only questions. It has a timer, a question navigator and flags, then answer review, topic and skill analysis, and a history of past mocks.
- **Readiness.** Combines topic coverage, mastery, reasoning-question accuracy and timed mock results. It is never quiz accuracy alone, and it cannot reach "Exam-ready" until there is a mock result in every subject.
- **Subtle gamification.** There are no leaderboards, speed rewards, compulsory streaks or pop-ups.
  - **Learning journey** (`#/journey`). Every topic has six steps: Learn, Explore, Practise, Challenge (about 4 minutes of problem-solving), Check understanding and Master. On the journey page the steps open in order, but they never block the 90-day plan or the Learn and Practise pages.
  - **Named mastery badges**, such as Fraction Explorer, Grammar Champion and Science Investigator, plus Kept going, Big improvement, Journey complete and Checkpoint Ready. Badges are shown quietly on the results page, never as pop-ups, and never during mocks.
  - **Hint, then a second try.** In practice activities, a first wrong answer gets an encouraging message and the hint instead of the answer. Mocks, checks and diagnostics are unchanged.
  - **Story missions** (`#/missions`). Four optional adventures: The Missing Planet, The Mystery of the Missing Numbers, The Detective's Grammar Challenge and The Science Explorer. Each chapter is a short scene with two original questions and a "case note". A mission opens once one of its topics has been started, and its chapters then open in order. Answers count towards topic mastery, but mission questions never appear in practice sets, diagnostics, mocks or the plan.
  - **Progress garden.** Each topic is a plant: a seed when the topic is started, a leaf for each journey step, and a bloom when it is mastered. It can be turned off in Settings.
  - **Home cards** for Continue learning, My learning journey, Today's challenge, Explore & discover, My achievements and Checkpoint practice. There is also an optional progress garden.

## Run locally

Browsers block `fetch()` for files opened straight from disk, so serve the folder:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy to GitHub Pages

Go to **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, then pick `main` and `/ (root)`. The `.nojekyll` file makes Pages serve the files as they are.

## Project structure

```
index.html            single-page app shell (hash routing)
css/styles.css        design system
js/app.js             router, session runner
js/core/              util, store (storage adapter), content loader
js/engine/            pure logic: marking, analytics, srs, sessions, planner, badges
js/components/        quiz runner, task list, charts and visuals
js/views/             one file per page
data/curriculum.json  subjects → topics (with exam weight and objectives)
data/questions/*.json question banks (diagnostic / practice / mock pools)
data/lessons/*.json   one lesson per topic
data/passages.json    original reading passages
data/writing.json     writing tasks with success criteria
data/command-words.json
data/badges.json      badge names and milestone badges (optional: plain names are used if missing)
data/missions.json    story missions and their questions (optional; questions use the 'mission' pool)
js/engine/journey.js  six-step learning journey (pure; reads older saves too)
tests/                node:test suites for content, engine and gamification
tests/fixtures/       realistic saved progress from before the journey update
tests/e2e/browser.mjs Playwright check of every page with real saved progress
```

### Adding questions

Add an object to the right `data/questions/<subject>.json`:

```json
{ "id": "m-frac-p20", "subject": "maths", "topic": "m-frac", "pool": "practice",
  "skill": "reasoning", "difficulty": 2, "command": "calculate", "type": "numeric",
  "prompt": "…", "answer": 24, "unit": "cm", "hint": "…", "explanation": "…",
  "steps": ["…"], "mistakes": { "12": "Halved instead of doubled" } }
```

- **Types:** `mcq` (`options` plus the index in `answer`), `multi` (an array of indices), `numeric` (accepts fractions, units and `$`), and `text` (a list of accepted answers).
- **`mistakes`:** maps a wrong answer to the misconception behind it. The site uses this to explain errors and to find repeated mistakes.
- **Pools:** `diagnostic` questions are used only in diagnostics, and `mock` questions only in mocks.

Run `npm test` to check your new questions. It fails on a bad topic id, a missing explanation, or an answer the marker would reject.

### Students' saved progress

Updates must never break saved progress. The rules:

- Only ever add fields to the saved state, and keep the storage key `checkpoint-prep:v1`.
- Never change a badge id.
- Never change how existing fields are read.

`tests/gamification.test.mjs` loads three realistic saves made by the code from before the journey update. It checks that mastery, readiness, priorities, weekly reports, today's plan and badges come out exactly as before.

### Backend later

All persistence goes through `Store` and an adapter in `js/core/store.js`. To sync to a server, write a `RemoteAdapter` with the same `load` and `save` methods. The engine modules are pure functions of `(state, content)` and work unchanged.

## Tests

```bash
npm test                  # content, engine, gamification and three full student scenarios
node tests/e2e/browser.mjs  # browser check of every page (needs Playwright + Chromium)
node tests/simulate.mjs   # writes day-by-day scenario output to tests/sim-output/
```

The scenario tests simulate three students day by day from setup to the last exam: a quick learner, a reluctant slower learner, and one who needs a push but learns fast once interested. They check that no planning rule is ever broken.

## Content note

All questions, passages, lessons and writing tasks are original practice material written to match Cambridge Primary learning objectives and question styles. They are **not** Cambridge past papers. Cambridge Primary Checkpoint is a trademark of Cambridge University Press & Assessment, which is not affiliated with this project.
