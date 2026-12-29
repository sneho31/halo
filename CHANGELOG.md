# Changelog

What changed for people who use HALO, newest first. Versions follow [Semantic Versioning](https://semver.org).

## Unreleased

### Added
- **Backup to your Google Drive**: HALO keeps your tasks, sessions and settings in a hidden folder of your own account and brings them back on a new phone. Turn it on under You → Backup.
- "I've used HALO before" on the first screen, to restore a backup instead of starting over.

### Changed
- Disconnecting the calendar signs HALO out of Google but no longer takes back its access, because that could delete a backup. You can remove the access in your Google account.

## 1.2.0 (2026-12-26)

### Added
- **A new HALO**: round, with a crooked halo and ten moods, small pen marks beside him, an opening animation, and a new app icon and splash screen.
- "I can work today" on a rest day: HALO plans your open tasks for today.
- "Did you do these sessions?": after a new due date or length, HALO asks about the task's sessions from earlier today that aren't marked done, and plans that work again.
- Reminders for things that aren't tasks, such as "remind me to call the bank on Monday at 10".
- Dates and times can be picked from a calendar and a clock, or typed.
- "Move the report to Tuesday" changes the due date.
- "Mark done" on every card on the Tasks page.
- A bar offers to restart HALO when a new version has been downloaded, and the You page shows the version with a button to check for a newer one.

### Changed
- After "Plan it", HALO says one line and asks nothing. His questions wait for a later visit.
- When a task doesn't fit, the extra margin gives way first, and HALO sums up which sessions would move.
- Page titles and HALO's questions stand on top; everything you touch starts nearer the middle, within reach of your thumb.
- HALO always shows and always asks. The Chatty, Quiet and Off setting is gone.
- Finished tasks are faded on the Tasks page too.

### Fixed
- Reminders could come minutes late, or up to an hour for ones set further ahead. They now come on time, also with HALO closed.
- In Pitch black, renaming a task hid its name behind the selection.
- The cursor disappeared inside highlighted words when adding a task.
- With TalkBack on, tasks could sit behind the bottom bar or under the page title, where a tap missed them.
- "Move AI CT to Tuesday" didn't find tasks with short names.
- The free time card counts only the time that is really left before bed.
- A 20-minute task was planned as 15 minutes. A length is now rounded up to the next quarter hour, never down.
- The Now card said "Back to focus" when the focus timer had never been started.

## 1.1.0 (2026-12-23)

### Added
- The on-phone AI model downloads in the background: it goes on with HALO closed, waits for Wi-Fi, and picks up where it stopped.
- Every widget size has its own entry in Android's widget list.
- Work hours and fixed times can run past midnight, such as 9 PM to 1 AM.

### Changed
- HALO no longer assumes working hours. Only your sleep is guessed until you say otherwise, and Sunday starts as a day off.
- Tapping a title on Today opens the task.
- Finished tasks are faded on Week, as they are on Today.
- Widgets have no outline.

### Fixed
- The microphone on the Quick add widget said "Didn't catch that" before it had listened.
- A task added from the widget shows on the widgets at once, also with HALO closed.
- The keyboard no longer covers the buttons when adding a task from the widget.
- A one-time fixed time in the past kept blocking that weekday.
- One Google calendar that can't be read no longer stops the others from connecting.

## 1.0.0 (2026-12-23)

The first version for daily use.

- **Add a task in one sentence**, typed or spoken, with help from HALO on what to say next.
- **A plan around your day**: sleep, work, fixed times, rest days and a daily limit, with a reason for every session.
- **Re-planning** when something changes, with Undo, and options when a task doesn't fit.
- **Changing the plan by saying it**, such as "I can't work on Thursday" or "move the report to Monday".
- **Focus timer** with breaks, live in the status bar and on the lock screen.
- **Evening check-in and weekly review.**
- **Reminders** before sessions, with Start, In 15 min and Move.
- **Google Calendar**: plans around your events and can show the plan in its own calendar.
- **Optional on-phone AI** for messy sentences.
- **Widgets**: Now, Now and next, and Quick add.
- **Light, Dark and Pitch black**, in three colour themes.
