# Architecture

HALO is a React Native app with no backend. Everything that matters happens on the phone: reading a sentence, planning, and storing the plan.

- [The main idea](#the-main-idea)
- [Layers](#layers)
- [From a sentence to a plan](#from-a-sentence-to-a-plan)
- [The scheduling engine](#the-scheduling-engine)
- [When something changes](#when-something-changes)
- [Data](#data)
- [Outside the app's window](#outside-the-apps-window)
- [Connections](#connections)
- [Decisions](#decisions)

## The main idea

**The AI understands, the engine decides.** Reading "report by fri, 5ish hours" is fuzzy, and a language model helps with it. Deciding when to work isn't: a session in the middle of the night or after the deadline is simply wrong. So the model never sees the plan and never places a session. That is the job of a deterministic engine whose rules can be tested.

## Layers

```mermaid
flowchart TD
  UI["Screens and components<br/>src/app, src/ui, src/onboarding, src/launch, src/mascot"]
  W["Widgets, focus pill, AI download<br/>modules/halo-live (Kotlin), src/widgets"]
  S["App state and actions<br/>src/state"]
  AI["Understanding<br/>src/ai"]
  E["Scheduling engine<br/>src/engine"]
  C["Google Calendar<br/>src/calendar"]
  DB[("SQLite<br/>src/db")]
  UI --> S
  W <--> S
  UI --> AI
  S --> E
  S --> C
  S --> DB
  C --> DB
```

| Folder | Responsibility |
|---|---|
| `src/app/` | Routes (Expo Router), one file per screen. `(tabs)/` holds Today, Week, Tasks and You; `(dev)/` holds the demo tools and test screens, which daily and production builds skip |
| `src/ui/` | Design system and shared components: theme, time dial, cards, bottom bar |
| `src/onboarding/`, `src/launch/`, `src/mascot/` | The first run, the opening animations, and HALO |
| `src/copy/` | Every piece of app text |
| `src/state/` | The Zustand store (`store.ts`) and the actions behind it (`service.ts`): add, move, check in, re-plan, undo |
| `src/ai/` | Rule parser, on-phone model, merging the two, voice, plan commands |
| `src/engine/` | Planning, repair, making room, options when a task doesn't fit, focus rounds |
| `src/backup/` | Backup to the user's Google Drive, and restoring it |
| `src/google/` | Google sign-in, shared by the calendar and the backup |
| `src/calendar/` | Google sign-in and API, which events count as busy, HALO's own calendar |
| `src/db/` | Schema, numbered migrations, and the only code that reads and writes the database |
| `src/widgets/` | The add sheet that opens from the widget, and keeping the widgets up to date |
| `modules/halo-live/` | Native Android code: widgets, the live focus notification, the background download |
| `plugins/` | Build-time Android settings: what goes into the phone's backup |

The engine imports nothing from the other folders. It can be read, tested and changed on its own.

## From a sentence to a plan

```mermaid
sequenceDiagram
  actor U as User
  participant F as Add form
  participant R as Rule parser
  participant M as On-phone model
  participant A as Actions
  participant E as Engine
  U->>F: "finsh reprot by friday, 5 hours"
  F->>R: on every keystroke
  R-->>F: title, deadline, length, kind (at once)
  opt model installed, at a pause in the typing
    F->>M: the same sentence
    M-->>F: cleaner title and kind
  end
  U->>F: Plan it
  F->>A: add the task
  A->>E: tasks, day, sessions, now
  E-->>A: sessions with reasons, and what didn't fit
  A-->>F: the plan, or options to make it fit
```

1. **The rule parser** (`ruleParser.ts`) answers immediately, offline and on every phone. It finds dates, lengths, weekdays and fixed times, and marks what it had to guess.
2. **The model** (Gemma 3 1B through llama.rn) is optional. When the typing pauses it reads the same sentence, and `refine.ts` merges the answers. The rules keep every length they understood; the model improves the title and the kind, and fills in a length only where the rules were guessing. Anything the user changed by hand stays.
3. **"Plan it" never waits for the model.** If it is still reading, the title is tidied afterwards, with Undo.
4. **Voice** goes through the phone's speech recogniser and arrives as text at step 1.
5. **Plan commands**, such as "I can't work on Thursday", are recognised before a sentence is treated as a task, and shown as a preview first.

## The scheduling engine

A constraint-based greedy scheduler, ordered by earliest deadline first. `planAll` in `planner.ts` takes the tasks, the user's day, the existing sessions and the current time, and returns sessions plus whatever didn't fit.

**Hard rules**, true for every session it places:

- not during sleep, in the first hour after waking, during work, or over a fixed time
- never two at once, with a 15-minute break in between
- never after the task's deadline, and never in the past
- never over the day's capacity: the daily limit or 70 % of the free time, whichever is smaller; nothing on rest days (the user can open a rest day or lengthen a day when a task needs it)
- finished, started and pinned sessions stay, and nothing moves within the next hour

**Preferences**, which choose between the times that are allowed: spread the work over the days with a little more early on, finish before the last days, use the user's best hours, avoid fragments, and change as little as possible.

**Estimates are corrected**, because people tend to underestimate. New tasks get a margin of 10 to 50 % depending on their length. After five timed tasks of a kind, the user's own average replaces it. The margin can be trimmed for a task that is short of time.

**Every session carries a reason** taken from the rule that decided it, so the app can answer "Why here?" truthfully.

A day ends at bedtime, not at midnight: for someone who sleeps at 2:30, one o'clock still belongs to the evening before.

The rules are checked by `problems()` in `src/engine/testing/invariants.ts`, on hand-written weeks and on hundreds of random ones. See [testing.md](testing.md).

## When something changes

A new task, a new meeting, a missed session or the evening check-in all take the same path:

1. **Repair, don't rebuild.** Sessions that are still valid keep their place. Only missing time is planned.
2. **Make room if needed.** If a task with an early deadline doesn't fit, the engine looks for the fewest sessions of later-due tasks to move.
3. **Small changes are applied, bigger ones ask.** Up to three moves, all today or tomorrow, happen at once, with Undo. Anything larger waits for the user's OK.
4. **If it still doesn't fit**, the task is marked At risk and HALO offers what would work: trim the margin, use a rest day, work longer on one day, move the deadline, and so on.
5. **The change is recorded** with its cause, so it can be explained and undone.

## Data

The SQLite database on the phone is the only copy HALO keeps. `src/db/schema.ts` defines it, and `migrations.ts` brings older versions up to date, step by step.

| Table | Holds |
|---|---|
| `profile` | Sleep, work, daily limit, rest days, and which of these are only guesses |
| `tasks` | Title, the original sentence, deadline, estimate, kind, progress |
| `sessions` | When each task is worked on, its state, whether it is pinned, and the reason |
| `commitments` | Fixed times: weekly or on one date |
| `change_sets`, `change_items` | What each re-plan moved, and why |
| `app_meta` | Settings and small facts, including the calendar's events and answers |

Times are saved as UTC milliseconds. Hours of the day are minutes since midnight, and an end past 1,440 means the next morning.

If the user has Google backup turned on, Android backs up the database but not the AI model (`plugins/backup-rules.js`): one file of 806 MB would push the app over Android's limit, and nothing would be saved at all.

## Outside the app's window

- **Widgets** are native Android views. The app hands them a snapshot of the coming plan, so they stay correct for a while without the app running. The Quick add sheet runs the same parser and engine as the app.
- **The focus pill** is a live notification with the timer and its buttons. The buttons open the app through `halo://` links.
- **Reminders** are local notifications, scheduled again after every change to the plan.
- **The model download** is an Android background job, so it survives closing the app, a lost connection and a restart of the phone.

## Connections

HALO works offline. It connects only to Google (sign-in and Calendar, if connected), Hugging Face (the model download) and Expo (app updates). Speech is handled by the phone's own service. What each of them receives is listed in [PRIVACY.md](../PRIVACY.md).

## Decisions

| Decision | Why |
|---|---|
| No backend and no account | A plan is personal, and the app has to work offline. There is also nothing to run or to leak |
| A greedy engine, not a general solver | It takes the same input to the same plan, changes little when one thing changes, and can explain each choice |
| Rules first, model second | Rules are instant, predictable and work on every phone. The model is better at messy titles, so it does only that |
| The model is downloaded, not bundled | It would add 806 MB for people who don't need it |
| All text in one place | One voice across the app, and a test can check it |
