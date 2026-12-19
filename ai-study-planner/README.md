# AI Study Planner

A study planner that builds a personalised timetable from your subjects, exam dates and free hours, ranks topics by priority, tracks your scores and progress, and reschedules itself when you miss sessions.

It runs entirely in the browser. There is no backend, no database and no API key.

## Features

| # | Objective | Where to find it |
|---|-----------|------------------|
| 1 | Personalized study scheduling | **Week** tab. Timetable built from subjects, exam dates, daily hours, start times, session length and study style |
| 2 | Smart task prioritization | **Priorities** tab. Topics ranked by exam proximity, difficulty, importance, weakness and syllabus left |
| 3 | Performance analysis | **Performance** tab. Log test scores, see averages, trends and weak topics |
| 4 | Adaptive study planning | Missed or unmarked sessions are rescheduled; "easy / okay / hard" ratings adjust the time a topic still needs |
| 5 | Time management | Sessions plus short and long breaks fitted into your daily hours; shortfall warnings before each exam |
| 6 | Progress tracking | **Progress** tab. Daily and weekly chart, syllabus coverage, streak, completed and pending lists |
| 7 | AI-based recommendations | **Coach** tab. Rule-based suggestions from your own data |

### How the priority score works

```
score = 30% exam proximity
      + 20% topic difficulty (blended with subject difficulty)
      + 20% subject importance
      + 20% weakness (recent test scores and your confidence rating)
      + 10% share of the subject's syllabus still uncovered
      + 3 points per missed session (up to 10)
```

Each day is filled from the top of this list. Scores are recalculated for each future date, so a topic whose exam is getting closer rises over time. In "mix subjects" mode the planner avoids placing the same subject in back-to-back slots.

## Project structure

```
ai-study-planner/
├── index.html              Page markup
├── css/
│   └── style.css           Styles, light and dark themes
├── js/
│   ├── engine.js           Scheduling, priorities, analysis (no DOM, unit tested)
│   └── app.js              Views, storage and event handling
├── tests/
│   └── engine.test.js      Unit tests (Node's built-in test runner)
├── .github/workflows/
│   └── test.yml            Runs the tests on every push
├── package.json
├── .gitignore
├── LICENSE
└── README.md
```

## Run it locally

You need nothing installed to use the app: open `index.html` in a browser.

To run it from a local web server and to run the tests, install [Node.js](https://nodejs.org) 18 or newer, then:

```bash
npm install      # installs the "serve" dev server (the app itself has no dependencies)
npm start        # http://localhost:3000
npm test         # runs the engine tests
```

No Node? Any static server works, for example `python3 -m http.server 3000`.

## Publish on GitHub

```bash
cd ai-study-planner
git init
git add .
git commit -m "Initial commit: AI study planner"
git branch -M main
git remote add origin https://github.com/<your-username>/ai-study-planner.git
git push -u origin main
```

Create the empty repository on GitHub first (no README, no .gitignore, no license), then run the commands above.

### Host it free with GitHub Pages

1. Open the repository on GitHub, then **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Choose branch **main** and folder **/ (root)**, then save.
4. After a minute the app is live at `https://<your-username>.github.io/ai-study-planner/`.

## Data and privacy

Everything you enter is saved in your browser's `localStorage` on that device. Nothing is uploaded. Clearing site data erases your plan, and a plan made on one device does not appear on another.

The first launch shows example data. Use **Start with my own subjects** to clear it.

## Customising

- **Priority weights:** edit the `W` object in `js/engine.js`.
- **Break pattern:** change `slotsFor` in `js/engine.js` (default: a long break after every third session).
- **Colours and fonts:** edit the variables at the top of `css/style.css`.
- **Example data:** edit `seed()` in `js/engine.js`.

## Optional: AI coaching note

When the page is opened inside Claude (as an artifact), an extra "Ask Claude" button appears on the Coach tab. On GitHub Pages or a local server that button is hidden and everything else works the same. To add your own AI coaching you would call an LLM API from a small backend, so that the API key stays on the server and never in front-end code.

## License

MIT. Replace "Your Name" in `LICENSE` with your own.
