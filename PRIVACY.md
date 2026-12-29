# Privacy

*Applies to HALO 1.3. Last updated 29 December 2026.*

HALO keeps your plan on your phone. There is no HALO account and no HALO server, the app has no ads, and it collects no analytics or crash reports. The team behind HALO can't see your tasks.

A few features talk to other services. This page lists all of them.

## What HALO stores on your phone

- your tasks, sessions, fixed times and day settings
- HALO's messages from the last 7 days, and what it learned about how long tasks take you
- if you connect Google Calendar: your Google account's address, your calendars' names, the events from yesterday to 90 days ahead, and your answers about them

The sentences you type are read on the phone, by HALO's own rules and, if you downloaded it, the on-phone AI model.

## What leaves your phone, and when

| When | What is sent | To whom |
|---|---|---|
| **You speak a task** | The sound of your voice goes to your phone's speech service, which is usually Google's. Depending on the phone, it may be processed online. HALO gets the text back and doesn't keep the sound. | Your phone's speech service |
| **You connect Google Calendar** | HALO signs in with your Google account and reads the calendars you turn on. | Google |
| **You show your plan on your calendar** | Task names with their deadlines, and sessions if you choose that, are written to a separate "HALO" calendar in your Google account. | Google |
| **You turn on backup** | Your tasks, sessions, fixed times, reminders, settings and what HALO learned about your task lengths, with your phone's model name. Calendar events are not included. | Your own Google Drive |
| **You download the on-phone AI** | A normal file download (806 MB). Nothing about your tasks is sent. | Hugging Face |
| **HALO checks for a new version** | The app version, the kind of device and a random ID for this installation. Nothing about your tasks. | Expo |
| **Your phone makes a backup** | If Google backup is on in your phone's settings, Android includes HALO's database in it. That is everything in the list above, except the AI model. | Your own Google account |

As with any connection, these services also see your internet address.

Reminders, the focus timer and the widgets are made on the phone and send nothing. They do show task names on your home screen and in notifications, which may be visible on the lock screen.

## Google Calendar

HALO asks Google for two permissions: to read your calendars, and to manage only the calendars HALO itself creates. It can't change your own events. Event names are never given to the AI model, and calendar data is used only to plan around your events.

## Backup to Google Drive

Backup is off until you turn it on. HALO asks Google for one permission: to use a hidden folder in your Drive that belongs to HALO. It can't see your other files. While backup is on, HALO saves a copy there after changes and keeps up to three for each phone. The copies stay when you turn backup off or uninstall HALO, so you can restore them later.

## Permissions

| Permission | Used for |
|---|---|
| Microphone | Speaking a task. HALO listens only after you start it: by holding **+**, or with a microphone button in the app or on the widget |
| Notifications | Reminders, the focus timer and the progress of the AI download |
| Internet | The connections listed above |

## Your choices

- **Disconnect the calendar** under You → Calendar. HALO deletes the events it stored and stops reading your calendar; you can also have it remove the HALO calendar.
- **Turn off backup, or delete your backups from Google Drive**, under You → Backup.
- **Take back HALO's access to your Google account** in your [Google account's connections](https://myaccount.google.com/connections). This may also delete the backups.
- **Delete the AI model**, or **make HALO forget what it learned** about your task lengths, under You → HALO.
- **Delete everything** by clearing the app's data or uninstalling it. Backups in Google Drive are deleted under You → Backup. The phone's own backup is managed in your phone's backup settings.

## Changes and questions

Changes to this page are listed in the [changelog](CHANGELOG.md). Questions are welcome as an issue in this repository.
