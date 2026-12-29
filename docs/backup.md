# Backup to Google Drive

HALO can keep a backup of the user's plan in their own Google Drive, and bring it back on a new phone. There is no HALO server and no HALO account: the user's Google account is all it needs.

It is offered at three points: "I've used HALO before" on the first screen, "Keep your plan safe?" at the end of the first run, and **You → Backup**.

## What is saved, and where

| In the backup | Not in the backup |
|---|---|
| Tasks, sessions, fixed times, the user's reminders | Calendar events and the calendar connection (Google has them) |
| The day (sleep, work, limits, rest days) and app settings | The on-phone AI model |
| What HALO learned about task lengths | HALO's messages, the list of recent changes, a running focus timer |

It is one JSON file in Drive's [app data folder](https://developers.google.com/workspace/drive/api/guides/appdata). Drive hides that folder from the user and from other apps. HALO asks for the `drive.appdata` permission only, so it can't see any other file. The file is not encrypted by HALO itself: whoever can use the Google account through HALO can restore it.

## When it happens

- About 5 seconds after a change, but at most every 30 minutes, while HALO is open. Opening HALO checks too.
- Nothing is sent when nothing changed, and an unused phone is not backed up.
- Each phone keeps its newest copy of each of its last 3 days with a backup. A phone never deletes another phone's copies, so starting fresh on a new phone doesn't touch the old backup.
- A restore first backs up what is on the phone (when backup is on), then replaces everything in one database transaction. A damaged backup, or one from a newer HALO, is refused before anything changes.

It is not a sync: two phones don't follow each other.

## How it works

| File | What it does |
|---|---|
| `src/backup/snapshot.ts` | The plan → JSON, checking a downloaded one, and putting it back |
| `src/backup/drive.ts` | The Drive API (v3): list, save, read, delete |
| `src/backup/store.ts` | Connect, back up by itself, restore, turn off, delete |
| `src/backup/saved.ts` | What this phone remembers: account, last backup, status |
| `src/backup/demo.ts` | A pretend Drive for the web preview and the tests |
| `src/google/auth.ts` | Google sign-in, shared with the calendar |
| `src/onboarding/BackupSteps.tsx`, `src/ui/settings/BackupSettings.tsx` | The screens |

**One Google account.** The sign-in library keeps one account per app, so the calendar and the backup share it. Each asks only for its own permissions, and turning one off leaves the other signed in. Turning off the last one signs out but doesn't revoke HALO's access, because the hidden folder may be deleted along with it. Access is given back only after "Also delete my backups".

**Adding a column to the database?** Give it a default or allow null, and old backups keep working. If a later migration rewrites existing data, `checkBackup` has to do the same to an older backup. A new setting in `app_meta` is only backed up when it is added to `META_KEYS`.

## Setting it up (once per project)

It uses the Google Cloud project from [calendar.md](calendar.md), and needs:

1. **APIs & Services → Library**: enable the **Google Drive API**.
2. **Google Auth Platform → Data access**: add the scope `https://www.googleapis.com/auth/drive.appdata`. Google lists it as non-sensitive.
3. **Google Auth Platform → Audience**: publish the app (**In production**). In Testing, only listed test users can sign in, and [their permission ends after 7 days](https://support.google.com/cloud/answer/15549945), which would stop backups every week. The calendar's permissions are sensitive, so until Google has verified the app, connecting a calendar shows an "unverified app" screen and is limited to 100 new users.

## Tests

`src/backup/__tests__/` (what is saved, damaged backups, timing, restore), `src/google/__tests__/` (the shared sign-in and Google's errors) and `src/onboarding/__tests__/BackupSteps.test.tsx` (the first run). They use a pretend Drive, so check on a phone before a release: back up, uninstall, install, restore; then disconnect the calendar and back up again.
