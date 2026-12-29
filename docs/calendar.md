# Google Calendar

You → Calendar connects a Google account. HALO then:

1. **Plans around the user's events.** Busy events on the calendars the user turns on become fixed blocks for the planner, like the user's own fixed times.
2. **Asks about unclear events** ("Can I plan here?"): all-day events, events marked free, "maybe" replies, focus time and blocks of 4 hours or more. A repeating event is asked about once. Until the user answers, HALO uses a safe default.
3. **Optionally shows the plan on the calendar**, in a separate calendar called "HALO" that HALO makes. The user picks Off, Deadlines only or Deadlines and sessions. HALO never edits or deletes the user's own events.

Event titles stay on the phone. They are never sent to the on-phone AI or anywhere else.

## How it works

| File | What it does |
|---|---|
| `src/calendar/google.ts` | The Calendar REST API (v3) |
| `src/google/auth.ts` | Google sign-in, shared with the [backup](backup.md). Retries, token refresh, error codes |
| `src/calendar/demo.ts` | A demo calendar with made-up events. Used in the web preview and from the demo tools |
| `src/calendar/normalize.ts` | Google's events → HALO's `CalEvent` (drops cancelled and declined events, handles all-day and overnight ones) |
| `src/calendar/rules.ts` | Which events are busy, which are unclear, events → planner blocks |
| `src/calendar/write.ts` | What HALO's calendar should hold, and the smallest set of changes to get there |
| `src/calendar/sync.ts` | Reading and writing, one at a time; detecting what changed since the last plan |
| `src/state/store.ts` | `calStart`, `calConnect`, `calAnswer`, `calSync`, `calUse`, `calShow`, `calDisconnect`, `calReconnect` |
| `src/app/calendar/` | The connect sheet, "Can I plan here?" and one event's sheet |
| `src/ui/settings/CalendarSettings.tsx` | You → Calendar |

When it syncs: on opening the app and on coming back to it (at most every 5 minutes), with "Sync now", and when a calendar is turned on. It reads from yesterday to 90 days ahead. If the busy time changed, the plan is made again and the change card shows what moved (a big change waits for the user's OK, as with any other change). HALO's calendar is written about 4 seconds after the plan changes, so quick changes in a row make one write.

Edge cases it handles: no connection (keeps using what it read last), access taken back or expired (Today asks the user to sign in again), the user deleting the HALO calendar in Google (HALO stops writing there and says so), the user allowing reading but not writing, events past midnight, multi-day all-day events, declined and cancelled events, and closing the connect sheet halfway (nothing is saved).

## Setting up Google sign-in (once per project)

The app reads the calendar with the user's own Google account. Google has to know the app first:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and enable the **Google Calendar API**.
2. **OAuth consent screen**: External. Add the scopes `calendar.readonly` and `calendar.app.created`. In **Testing** mode, add each tester's Gmail address as a **test user** (up to 100); their permission ends after 7 days. For the backup the app has to be **In production**, see [backup.md](backup.md#setting-it-up-once-per-project).
3. **Credentials → Create OAuth client ID → Android**: package name `com.sneho31.halo`, and the **SHA-1** of the signing key. Get it with `eas credentials` (Android → the build profile → Keystore). Development, preview and production builds use the same EAS keystore unless set up otherwise; if a build is signed with a different key, add its SHA-1 as another Android client.
4. Optional: a **Web application** client ID, only needed if we later want an ID token for a server. Put it in an EAS environment variable `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, not in the code.
5. Make a **new development build** (`eas build --profile development --platform android`): the sign-in library has native code, so older builds can't use it. In an older build, Connect says sign-in isn't set up yet, and the demo calendar still works.

If sign-in fails with "isn't set up for this version", the package name or SHA-1 in step 3 doesn't match the build.

## Trying it without Google

- **Web preview**: `npm run web`, open `/today?demo=1`, then You → Calendar → Connect. The web preview always uses the demo calendar.
- **On a phone**: demo tools (long-press HALO on Today) → **Demo calendar**. Once it's connected, **A calendar invite appears** puts a meeting on your next session, to see HALO plan around it.

## Tests

`src/calendar/__tests__/`: `calendar.test.ts` (rules, normalising, the HALO calendar diff, the planner with events), `sync.test.ts` (reading, writing, deleted calendar, offline, sign-in, pinned sessions) and `flow.test.ts` (the whole flow through the app state, as the screens use it).
