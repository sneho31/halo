# H.A.L.O.

**Highly Autonomous Life Organizer.** Tell it a task in plain words ("client proposal by Friday, about 5 hours"), and it plans the work into your free time before the deadline, then adapts when your day changes.

React Native app (Expo SDK 58, TypeScript). First release: Android.

## What it does

- **Understands a sentence**, typed or spoken: title, deadline, length and kind of task. A rule parser answers at once; an optional on-phone AI model (Gemma 3 1B) improves messy sentences, offline.
- **Plans it**: a scheduling engine places sessions before the deadline, around sleep, work, fixed plans and a daily limit, with a reason for every session.
- **Adapts**: new tasks, new fixed times, missed sessions, the evening check-in and plan commands ("I can't work on Thursday", "move the report to Monday") re-plan the week, changing as little as possible, always with Undo.
- **Works with Google Calendar** (optional): plans around the user's meetings, asks about unclear events, and can show deadlines and sessions in a separate HALO calendar. Setup: [docs/calendar.md](docs/calendar.md).
- **Helps you start**: reminders before sessions, a focus timer with breaks, a first-step prompt, and a weekly review with running totals.

## Run it

H.A.L.O. needs a **development build**: Expo Go cannot load the on-phone AI, voice input or notifications.

```bash
npm ci --ignore-scripts   # on Windows, skip llama.rn's install script (it fails there and is not needed to run)
npm start                 # Metro; open the installed development build on the phone
```

- **Web preview** (no AI, voice or notifications): `npm run web`, then open `http://localhost:8081/today?demo=1` for a busy sample week.
- **Development build**: `eas build --profile development --platform android` (see `eas.json`), install the APK, then `npm start`.
- **Daily build** (runs without the laptop, no demo tools): `eas build --profile daily --platform android`, then install the APK. New JavaScript reaches it with `eas update --channel daily --environment preview`: the app fetches it when it opens and uses it the next time. After a native change (a package, a plugin, anything in `modules/`), raise `version` in `app.json` and make a new build; an update only goes to builds with the same version.
- **Over USB**: `adb reverse tcp:8081 tcp:8081`, then open the development build; it loads from the laptop in a few seconds.
- **Demo tools**: long-press HALO on Today. Time travel, a busy sample week, test reminders, a faster focus timer and more.

The on-phone AI model (806 MB) is downloaded inside the app: You → On-phone AI. Without it, the rule parser does everything.

## Check it

```bash
npm test             # Jest: about 210 tests
npm run typecheck    # TypeScript
PROPERTY_RUNS=2000 npx jest planner.property   # more random weeks for the engine's property tests
```

CI (`.github/workflows/tests.yml`) runs the typecheck and all tests on every push and pull request. How the tests are organised: [docs/testing.md](docs/testing.md).

## Folders

| Folder | What lives there |
|---|---|
| `src/app/` | Screens (Expo Router: one file per screen; `(tabs)/` holds Today, Week, Tasks and You) |
| `src/engine/` | Scheduling engine: planning, repair, making room, options when a task doesn't fit, focus rounds. Pure and deterministic |
| `src/state/` | App state (Zustand) and the actions that change the plan: adding, moving, check-in, reminders, plan commands, weekly review |
| `src/db/` | Local database (SQLite + Drizzle): schema, numbered migrations, repository |
| `src/calendar/` | Google Calendar: sign-in and API, the demo calendar, which events are busy, HALO's own calendar, syncing |
| `src/ai/` | Understanding a sentence: rule parser, on-phone model, merging the two, voice, plan commands |
| `src/ui/` | Design system and shared components: theme (Light, Dark, Pitch black), time dial, cards, bottom bar |
| `src/mascot/` | HALO, the mascot |
| `src/copy/` | Every piece of app text, in one place |
| `src/onboarding/` | The first run |
| `assets/` | App icon, splash image and sounds |

## How we work

One branch and one pull request per task (`feature/2.3-plan-actions`), reviewed by another member, merged only when CI is green. Commit messages are short and plain.
