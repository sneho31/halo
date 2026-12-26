# Changelog

What changed for people who use HALO, newest first. Versions follow [Semantic Versioning](https://semver.org).

## Unreleased

### Added
- A bar offers to restart HALO when a new version has been downloaded, and the You page shows the version with a button to check for a newer one.
- "Did you do these sessions?": after a new due date or length, HALO asks about the task's sessions from earlier today that aren't marked done, and plans that work again.

### Changed
- Page titles and HALO's questions stand on top; everything you touch starts nearer the middle, within reach of your thumb.
- HALO always shows and always asks. The Chatty, Quiet and Off setting is gone.
- Finished tasks are faded on the Tasks page too.

### Fixed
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
