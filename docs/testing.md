# Testing H.A.L.O.

```bash
npm test             # all tests (about 590)
npm run typecheck    # TypeScript
npm run lint         # ESLint
npx jest src/engine  # one folder
npx jest -t "make room"   # tests whose name matches
PROPERTY_RUNS=2000 npx jest planner.property   # more random weeks for the engine's property tests (default 300)
```

CI runs the typecheck, ESLint and every test on each pull request and on `main` (`.github/workflows/tests.yml`). A pull request is merged only when CI is green.

## What is tested, and how

| Layer | Where | How |
|---|---|---|
| **Scheduling engine** | `src/engine/__tests__/` | Unit tests for specific weeks, plus **property tests** (fast-check): hundreds of random weeks per property. Every plan is checked against the hard rules by one function, `problems()` in `src/engine/testing/invariants.ts`: no overlaps, nothing in sleep, work or fixed time, nothing after a deadline, no day over its limit. |
| **Understanding sentences** | `src/ai/__tests__/` | The rule parser on example sentences (dates, lengths in digits and words, weekdays), plan commands (sentences that must become commands, and tasks that must stay tasks), and the merge of the rule parser with the on-phone model, scored on 20 messy sentences recorded from a real phone (`gemmaS22.json`). |
| **Database** | `src/db/__tests__/` | The real schema and migrations, run on an in-memory SQLite (sql.js). |
| **App actions** | `src/state/__tests__/` | Each action on a real in-memory database: adding a task, making room, carry-forward on a new day, the evening check-in, Move, plan commands, reminders, the weekly review. Most check the result with `problems()` too, so no action can break a scheduling rule. |
| **Screens and components** | `src/ui/__tests__/` | React Native Testing Library: what a person or a screen reader can find and do (roles, names, buttons that work). `render` and `fireEvent` are async in this version, so use `await`. |
| **Pure screen logic** | `src/ui/__tests__/`, `src/ui/today/__tests__/` | Layout maths (session strips, the time dial) and what Today shows. |
| **App text** | `src/copy/__tests__/` | No banned words (must, should, overdue, failed…) anywhere in the app text. |

## The whole app (Selenium and Appium)

`e2e/` uses HALO the way a person does: open it, type a sentence, press the buttons, read the result. Selenium drives the web version in Chrome, and Appium drives the Android app on an emulator. The test cases, and how to run them, are in [e2e/README.md](../e2e/README.md).

```bash
pip install -r e2e/requirements.txt
npm run e2e            # in the browser, also run by CI
npm run e2e:android    # on an emulator, needs Appium
```

## Writing a test

- **Name it by behaviour**, in plain words: `"a late sleeper's day has not ended at 1:00"`, not `"test dayOf 2"`.
- **Use a fixed clock.** Pass `now` in; never read the real time. Tests run on fixed dates (for example Monday 30 November 2026).
- **Build the data you need** with `seedLines(db, now, [...])` or the busy sample week `seedDemo(db, now)` (`src/state/demo.ts`). Don't depend on the sample week's exact sessions: it may change.
- **Check the rules, not only the numbers:** after any change to the plan, `expect(problems(loadPlanInput(db, now), sessions)).toEqual([])`.
- **Components:** wrap themed components in `ThemeProvider` and `SafeAreaProvider` (see `src/ui/__tests__/components.test.tsx`), find things with `getByRole(…, { name })`, the way a screen reader would.

## Set-up notes

- Jest uses the `jest-expo` preset. `jest.setup.js` runs Reanimated's test set-up; `jest.config.js` points Jest at Reanimated's resolver and at the icon library's CommonJS build.
- **The tests go through the React Compiler, as the app does** (`jest.config.js`; Jest leaves it out by default). The compiler knows hooks by their name only. A hook or a store that is read like one must start with `use`: `const useModelStore = create(…)`, never `const store = create(…)`. With the wrong name it works without the compiler and crashes with it.
- On Windows, install with `npm ci --ignore-scripts` (llama.rn's install script fails there; tests don't need it).

## On the phone

Some things can only be checked on a real phone: notifications, voice, the on-phone model, haptics and sounds, 200 % text and TalkBack. Before a release, go through each main workflow on the phone: first run, adding a task by typing and by voice, a reminder, focus mode, the evening check-in, a change that moves sessions, and the largest text size with TalkBack on.
