<div align="center">

<img src="docs/images/banner.png" alt="HALO" />

**Say what you need to get done. HALO finds the time.**

[![tests](https://github.com/sneho31/halo/actions/workflows/tests.yml/badge.svg)](https://github.com/sneho31/halo/actions/workflows/tests.yml) ![Android](https://img.shields.io/badge/platform-Android-187a7a)

[Features](#features) · [Quick start](#quick-start) · [Architecture](docs/architecture.md) · [Changelog](CHANGELOG.md) · [Privacy](PRIVACY.md)

</div>

HALO (Highly Autonomous Life Organizer) is a planner for Android that does the planning. Type or say "report by Friday, about 3 hours", and it splits the work into sessions, puts them in your free time before the deadline, and moves them when your day changes.

## A list says what. It never says when.

You have a report due on Friday. Here is the same week, twice:

| | With a to-do list | With HALO |
|---|---|---|
| **Monday** | You write "report" on your list. | You tell HALO. It books time for it on Tuesday, Wednesday and Thursday. |
| **Tuesday** | A meeting runs long, so you skip the report. | A meeting runs long, so HALO finds a new time for the report. |
| **Wednesday** | You're tired, so you skip it again. | You work on it for an hour, then stop. |
| **Thursday night** | You start the report at 11 PM. | The report is done. You're asleep. |

<details>
<summary><b>Why this keeps happening</b></summary>
<br>

- **We guess too low.** In [one study](https://doi.org/10.1037/0022-3514.67.3.366), students expected to finish their thesis in 34 days. It took them 55. HALO adds a margin, then learns your real pace.
- **Unplanned work stays on your mind.** In [another](https://doi.org/10.1037/a0024192), unfinished goals kept interrupting people's thoughts until they made a specific plan. HALO gives every task a time.

</details>

<img src="docs/images/gallery-1.png" alt="Four pictures: the planner that plans for you; your day, worked out; just say it, with a sentence turned into a task; and ways to make a task fit when it doesn't" />

<img src="docs/images/gallery-2.png" alt="Four pictures: a week where no day gets too full; the focus timer; HALO moving a session after a meeting was added; and the home-screen widgets" />

## Features

| | |
|---|---|
| **One sentence is enough** | Title, deadline, length and kind of task are read from plain words, typed or spoken. An optional AI model on the phone helps with messy sentences. |
| **A plan that fits your day** | Sessions go around sleep, work, fixed times and a daily limit. Each one says why it is where it is. |
| **Changes without the mess** | A new meeting or a missed session moves as little as possible. Bigger changes ask first, and there is Undo. |
| **Honest about time** | If a task doesn't fit before its deadline, HALO says so right away and offers ways to make it fit. |
| **Help with starting** | Reminders, a focus timer with breaks, and an evening check-in that re-plans what is left. |
| **Learns your pace** | After five timed tasks of a kind, your real pace replaces the standard safety margin. |
| **On the home screen** | Three widgets: Now, Now and next, and Quick add with a microphone. |
| **Backup** *(optional)* | Kept in a hidden folder of your own Google Drive, and back on a new phone in a few taps. |
| **Google Calendar** *(optional)* | Plans around your events, and can show the plan in a separate HALO calendar. |

## Your plan is yours

- No account, no ads, no analytics. Your tasks are stored on your phone.
- Planning works offline. Voice, Google Calendar, backup and the optional AI download are the main things that use the internet, and [PRIVACY.md](PRIVACY.md) lists every connection.
- HALO is for Android only for now. The on-phone AI is an 806 MB download, and everything else works without it.

## Quick start

You need Node 22 and, to run it on a phone, an Android device with a 64-bit ARM processor.

```bash
git clone https://github.com/sneho31/halo.git
cd halo
npm ci              # on Windows: npm ci --ignore-scripts
npm run web         # then open http://localhost:8081/today?demo=1
```

The web preview opens with a busy sample week. It has no on-phone AI, notifications or widgets; those need a development build, because Expo Go can't load HALO's native code:

```bash
npx eas-cli build --profile development --platform android   # once, and after native changes
npm start                                                    # then open the installed build
```

More on builds, updates and the demo tools: [CONTRIBUTING.md](CONTRIBUTING.md).

## How it works

**The AI understands, the engine plans, you decide.**

```mermaid
flowchart LR
  A["Your sentence<br/>typed or spoken"] --> B["Rule parser"]
  B -. "if installed" .-> C["On-phone AI"]
  B --> D["Task"]
  C -.-> D
  D --> E["Scheduling engine"]
  F["Sleep, work, fixed times,<br/>calendar, daily limit"] --> E
  E --> G["Plan, with a reason<br/>for every session"]
  G --> H["Today, widgets,<br/>reminders, focus timer"]
```

The language model only helps read a sentence. Every session is placed by a deterministic scheduler that checks the hard rules (never in your sleep, never over a fixed time, never after the deadline), so the same input always gives the same plan. The details are in [docs/architecture.md](docs/architecture.md).

### Built with

React Native, Expo SDK 58, TypeScript, SQLite with Drizzle, Zustand, Reanimated, llama.rn with Gemma 3 1B, and Kotlin for the widgets and the live focus timer.

## Documentation

| | |
|---|---|
| [Architecture](docs/architecture.md) | How a sentence becomes a plan, the layers, and where data lives |
| [Testing](docs/testing.md) | What is tested, how, and how to write a test |
| [Backup](docs/backup.md) | What is saved in Google Drive, when, and how restoring works |
| [Google Calendar](docs/calendar.md) | How syncing works, and setting up Google sign-in |
| [Contributing](CONTRIBUTING.md) | Set-up, branches, pull requests, builds and releases |
| [Privacy](PRIVACY.md) · [Security](SECURITY.md) | What stays on the phone, what doesn't, and reporting a problem |

## License

Copyright © 2026 the HALO authors. All rights reserved; see [LICENSE](LICENSE). HALO uses open-source work by others, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
