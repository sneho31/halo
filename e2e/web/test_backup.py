"""Backup, with a pretend Google Drive that lives in the browser."""
import pytest

# Everything HALO saved is gone, as on a new phone. The pretend Drive (localStorage) stays.
NEW_PHONE = """
const done = arguments[0];
(async () => {
  const root = await navigator.storage.getDirectory();
  const names = [];
  for await (const [name] of root.entries()) names.push(name);
  for (const name of names) await root.removeEntry(name, { recursive: true });
  return names.length;
})().then(done, (e) => done(String(e)));
"""


@pytest.mark.case("W15")
def test_a_plan_comes_back_on_a_new_phone(app):
    app.open()
    app.tap("Add my first task")
    app.type_task("Write report by Friday, about 3 hours")
    app.tap("Plan it")
    app.tap("Later")
    app.tap("Not now")  # reminders
    app.tap("Back up with Google")
    app.find("tab", "Today")
    app.tap("You", role="tab")
    app.find("button", "Backup. Backed up", starts=True)

    app.driver.get(app.url + "/favicon.ico")  # HALO is closed, so its files can be removed
    assert app.driver.execute_async_script(NEW_PHONE) == 1
    app.open()
    app.tap("I've used HALO before")
    app.tap("Continue with Google")
    app.sees("I found your backup")
    app.tap("Restore")
    app.tap("Not now")  # reminders
    app.sees("Your plan is back.")
    app.find("button", "Write report", starts=True)
