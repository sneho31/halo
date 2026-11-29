# H.A.L.O.

**Highly Autonomous Life Organizer**: tell it a task in plain words, and it plans the work into your free time before the deadline, then adapts when your day changes.

Cross-platform React Native app (Expo, TypeScript). Phase 1 release: Android.

## Run it

```bash
npm install
npm start          # then scan the QR code with Expo Go, or press "w" for the web preview
```

## Check it

```bash
npm test           # Jest: engine, parser and app text tests
npm run typecheck  # TypeScript
```

## Folders

| Folder | What lives there |
|---|---|
| `src/app/` | Screens (Expo Router: one file per screen) |
| `src/engine/` | Scheduling engine: planning, repair, options when a deadline can't be met |
| `src/db/` | Local database (SQLite + Drizzle) |
| `src/ai/` | Understanding a task: rule parser, `parseTask`, on-device model |
| `src/ui/` | Design system: colours, type, bottom bar, shared components |
| `src/mascot/` | HALO, the mascot |
| `src/copy/` | Every piece of app text |
| `src/onboarding/`, `src/reminders/` | First run; notifications, check-in, weekly review |
| `supabase/` | Edge Functions (AI proxy, backup) and database policies |
| `e2e/` | End-to-end tests |

## How we work

One branch and one pull request per task (`feature/1.5-rule-parser`), reviewed by another member, merged only when CI is green.
