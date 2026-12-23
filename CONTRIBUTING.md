# Contributing

## Set up

You need Node 22. For phone builds you also need access to the project on [Expo](https://expo.dev).

```bash
npm ci              # on Windows: npm ci --ignore-scripts (llama.rn's install script fails there and isn't needed)
npm run web         # web preview; http://localhost:8081/today?demo=1 fills in a busy sample week
```

The web preview is the quickest way to work on screens and planning. The on-phone AI, notifications, widgets and the focus pill need a phone with a development build. Expo Go can't load them.

| Command | What it does |
|---|---|
| `npm start` | Metro, for a phone with a development build |
| `npm run web` | The web preview |
| `npm test` | All tests |
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint (not part of CI yet; please don't add new problems) |
| `npm run demo` | Replaces the plan on a phone connected by USB with a sample week. Needs a build with demo tools |

**Over USB**: `adb reverse tcp:8081 tcp:8081`, then open the development build.

**Demo tools**: long-press HALO on Today in a development or preview build. They fake the time, load sample data, send test reminders and speed up the focus timer. Daily and production builds don't have them.

## Making a change

1. **Branch from `main`**, named after its purpose: `feature/recurring-tasks`, `fix/widget-mic`, `docs/privacy`, `chore/update-expo`.
2. **Keep it to one thing.** A small pull request gets a better review.
3. **Add or update tests** with any change in behaviour. [docs/testing.md](docs/testing.md) explains how.
4. **Run `npm test` and `npm run typecheck`** before you push.
5. **Open a pull request** that says what changes for the user and how you checked it. Add screenshots for anything visible, in light and dark.
6. **Merge when CI is green**, with a merge commit.

Commit messages are one short, plain line: `fix the microphone on the quick add widget`.

If people will notice the change, add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md). If it sends new data anywhere, or stores new data, update [PRIVACY.md](PRIVACY.md) in the same pull request.

## House rules for the code

- **The engine stays pure.** `src/engine/` imports nothing from the rest of the app and never reads the clock: `now` is passed in.
- **Hard scheduling rules are never broken.** After any change to the plan, `problems()` must find nothing.
- **All app text lives in `src/copy/`**, in plain words that never blame the user. A test looks for banned words.
- **Hooks and stores start with `use`.** The React Compiler knows them by name only, and a wrong name crashes the built app.
- **A database change needs a new numbered step** in `src/db/migrations.ts`. Never edit an old one.
- **Colours, sizes and spacing come from `src/ui/theme.ts`.** Check Light, Dark and Pitch black.
- **Accessibility is part of done**: a name for every button, targets of at least 48 dp, and text that still fits at 200 %.

## Builds

Builds run on EAS; the profiles are in `eas.json`.

| Profile | For | Demo tools |
|---|---|---|
| `development` | Working on the app with Metro | Yes |
| `preview` | Showing the app: an APK that runs by itself | Yes |
| `daily` | Using HALO every day; receives updates | No |
| `production` | Store releases | No |

```bash
npx eas-cli build --profile daily --platform android
```

A change that is only JavaScript can reach installed daily builds without a new APK:

```bash
npx eas-cli update --channel daily --environment preview --message "what changed"
```

After a native change (a package with native code, a plugin, anything in `modules/`, the icon), raise `version` in `app.json` and make a new build. An update only reaches builds with the same version.

## Releasing

1. Move the **Unreleased** notes in the changelog under the new version and date.
2. Set the version in `app.json` and `package.json`.
3. Run all tests and the typecheck, then build.
4. Install the APK over the previous version and check on a real phone that it opens, the tasks are still there, and the main flows work ([the list](docs/testing.md#on-the-phone)).
5. Tag the commit (`v1.2.0`) and publish a GitHub release with the notes and the APK.
