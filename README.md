<div align="center">

<img src="docs/images/banner.png" alt="HALO" />

**Say what you need to get done. HALO finds the time.**

[![tests](https://github.com/sneho31/halo/actions/workflows/tests.yml/badge.svg)](https://github.com/sneho31/halo/actions/workflows/tests.yml)

[Features](#features) · [Quick start](#quick-start) · [Architecture](docs/architecture.md) · [Changelog](CHANGELOG.md) · [Privacy](PRIVACY.md)

</div>

HALO (Highly Autonomous Life Organizer) is a planner for Android that does the planning. Type or say "quarterly report by Monday, about 6 hours", and it splits the work into sessions, puts them in your free time before the deadline, and moves them when your day changes.

It runs on the phone. There is no account and no HALO server, and planning works offline.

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
| **Google Calendar** *(optional)* | Plans around your events, and can show the plan in a separate HALO calendar. |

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

**The AI understands, the engine decides.** The language model only helps read a sentence. Every session is placed by a deterministic scheduler that checks the hard rules (never in your sleep, never over a fixed time, never after the deadline), so the same input always gives the same plan. The details are in [docs/architecture.md](docs/architecture.md).

**Built with** React Native, Expo SDK 58, TypeScript, SQLite with Drizzle, Zustand, Reanimated, llama.rn with Gemma 3 1B, and Kotlin for the widgets and the live focus timer.

## Documentation

| | |
|---|---|
| [Architecture](docs/architecture.md) | How a sentence becomes a plan, the layers, and where data lives |
| [Testing](docs/testing.md) | What is tested, how, and how to write a test |
| [Google Calendar](docs/calendar.md) | How syncing works, and setting up Google sign-in |
| [Contributing](CONTRIBUTING.md) | Set-up, branches, pull requests, builds and releases |
| [Privacy](PRIVACY.md) · [Security](SECURITY.md) | What stays on the phone, what doesn't, and reporting a problem |

## License

Copyright © 2026 the HALO authors. All rights reserved; see [LICENSE](LICENSE). HALO uses open-source work by others, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
