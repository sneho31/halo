# Security

## Supported versions

Only the latest release gets fixes.

## Reporting a problem

Please don't describe a security problem in a public place, such as a public issue or a chat. Use **Security → Report a vulnerability** on this repository where GitHub offers it. While the repository is private and that option isn't there, tell a maintainer directly.

Useful to include: the HALO version (You, at the bottom), the Android version, what happens, and the steps to make it happen.

## What matters most here

HALO has no server, so the sensitive parts are on the phone and in the build:

- the database with tasks and calendar events
- the Google connection (calendar and backup) and its access token
- backups in the user's Google Drive: what is written there, and what a restore accepts
- links into the app (`halo://`), and the buttons on widgets and notifications
- the download of the on-phone AI model, which is pinned to one revision; the background download also checks its SHA-256
- app updates delivered through Expo

## Keys and secrets

No key, token, keystore or `.env` file belongs in this repository. Signing keys are kept by EAS. If a secret is ever committed, treat it as leaked: replace it first, then clean up.
