# End-to-end tests

These tests use HALO like a person would: open it, type a sentence, press the buttons, read the result. Python and pytest run them.

| Folder | Tool | What it tests |
|---|---|---|
| `web/` | [Selenium](https://www.selenium.dev/) | The web version, in Chrome. 14 tests, also run by CI |

## Run the browser tests

You need Python 3.11 or newer, Chrome, and the app's packages (`npm ci`, on Windows `npm ci --ignore-scripts`).

```bash
pip install -r e2e/requirements.txt
npm run e2e
```

The first step builds the web version, which takes a minute or two. The result is `e2e/results/web.html`, with a picture of the screen in `e2e/results/` for every test that fails.

| Setting | What it does |
|---|---|
| `REUSE_BUILD=1` | Uses the last build. Quicker when only the tests changed |
| `HEADED=1` | Shows the browser while it works |
| `HALO_URL=https://…` | Tests a site that is already online |

One test: `npm run e2e -- -k check_in`

## Test cases in the browser

Every test starts with an empty HALO in a new browser profile. The clock is set to Monday 30 November 2026, 9:00, so the results are the same on any day. W02 starts at 7:00 and W12 goes on in the evening.

| Case | What the user does | What should happen |
|---|---|---|
| W01 | Opens HALO for the first time and adds "Write report by Friday, about 3 hours" | HALO plans 5 sessions, and the task is on Today |
| W02 | Answers the 3 questions: works Monday to Friday, 9:00 to 5:00 | Every session is before or after work |
| W03 | Skips the first run | An empty Today, with a line about where the plan will appear |
| W04 | Types a sentence with a date and a length | Name, date and length are filled in: Write report, Fri 4 Dec, 3 h |
| W05 | Adds a task without a date | HALO asks when it's due, and plans it after the answer |
| W06 | Opens a task that is due on Friday | 5 sessions from Monday on, and Friday is kept free |
| W07 | Changes the due date to tomorrow | Nothing is planned after the new date |
| W08 | Marks a task done, then opens it again | The counts go from 1 open to 1 done, and back |
| W09 | Deletes a task | It is gone from Tasks |
| W10 | Moves a session to 2:00 PM | The session is at 2:00 PM on Today |
| W11 | Adds the gym every Tuesday 8:00 to 9:00, then a task | Tuesday's session starts after the gym |
| W12 | Finishes the check-in in the evening | The check-in card goes away |
| W13 | Closes HALO and opens it again | The task is still there |
| W14 | Picks another theme and opens HALO again | The theme is remembered |

## What is still checked by hand

Home-screen widgets, voice, the on-phone AI, Google sign-in and TalkBack are checked on a real phone, see [testing.md](../docs/testing.md#on-the-phone).
