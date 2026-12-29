"""The main ways through HALO on Android, and what only a phone has: permission, Back, Home and notifications."""
import pytest

from halo_android import PACKAGE, day_ahead

DUE = day_ahead(6)
REPORT = f"Write report by {DUE}, about 3 hours"


@pytest.mark.case("A01")
def test_a_new_user_adds_a_first_task_and_allows_reminders(app):
    app.tap("Add my first task")
    app.type_task(REPORT)
    app.tap("Plan it")
    app.find("Done. I planned", starts=True)
    app.tap("Later")
    app.tap("Yes, remind me")
    app.allow()
    app.tap("Not now")  # backup
    app.find("Write report", starts=True)
    app.tap("You")
    app.gone("Reminders. Off")


@pytest.mark.case("A02")
def test_a_sentence_fills_in_the_name_the_date_and_the_length(app):
    app.skip_first_run()
    app.tap("Add a task")
    app.type_task(REPORT)
    app.find("What: Write report")
    due = app.find("By when: ", starts=True).get_attribute("content-desc")
    assert DUE.split()[0] in due and DUE.split()[1][:3] in due, due
    app.find("How long: 3 h")


@pytest.mark.case("A03")
def test_a_finished_task_can_be_opened_again(app):
    app.skip_first_run()
    app.add(REPORT)
    app.tap("Tasks")
    app.find("1 open · 0 done")
    app.tap("Mark done: Write report")
    app.find("0 open · 1 done")
    app.tap("Done: Write report. Opens it again")
    app.find("1 open · 0 done")


@pytest.mark.case("A04")
def test_tasks_are_still_there_after_closing_the_app(app):
    app.skip_first_run()
    app.add(REPORT)
    app.restart()
    app.tap("Tasks")
    app.find("1 open · 0 done")


@pytest.mark.case("A05")
def test_back_goes_from_a_task_to_the_list(app):
    app.skip_first_run()
    app.add(REPORT)
    app.tap("Tasks")
    app.tap("Write report, Due", starts=True)
    app.find("Whole task done")
    app.driver.back()
    app.gone("Whole task done")
    app.find("1 open · 0 done")
    assert app.driver.current_package == PACKAGE


@pytest.mark.case("A06")
def test_the_focus_timer_shows_as_a_notification_and_pauses_from_there(app):
    app.skip_first_run()
    app.add(REPORT)
    app.tap("Start focus")
    app.allow()
    app.find("Skip")
    app.home()
    app.driver.open_notifications()
    app.find("Focusing · round 1", starts=True)
    app.tap("Pause")
    app.find("Resume")
    app.find("Finish")


@pytest.mark.case("A07")
def test_a_deleted_task_is_gone(app):
    app.skip_first_run()
    app.add(REPORT)
    app.tap("Tasks")
    app.tap("Write report, Due", starts=True)
    app.tap("Delete")
    app.find("0 open · 0 done")
