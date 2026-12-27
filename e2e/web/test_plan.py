"""The plan through the day: moving a session, fixed times, the evening check-in, and what is remembered."""
import pytest

from halo_web import span

REPORT = "Write report by Friday, about 3 hours"


@pytest.mark.case("W10")
def test_a_session_moves_to_the_time_the_user_picks(app):
    app.skip_first_run()
    app.add(REPORT)
    app.tap("Move")
    app.tap("2:00 PM", role="radio")
    app.tap("Move to today 2:00 PM")
    app.find("button", "Write report, 2:00 – 2:45 PM", starts=True)
    app.sees("Moved from today")


@pytest.mark.case("W11")
def test_no_session_is_planned_over_a_fixed_time(app):
    app.skip_first_run()
    app.tap("Add a task")
    app.type_task("Gym every Tuesday 8:00 to 9:00")
    app.tap("Save fixed time")
    app.add(REPORT)
    app.open_task("Write report")
    # without the gym the session on Tuesday starts at 8:00; sessions 1 and 2 are on Monday, 3 is on Tuesday
    app.find("button", "Tuesday 1 Dec: 1 h planned")
    start, _ = span(app.names("button", "Session 3 of 5")[0])
    assert start >= 9 * 60


@pytest.mark.case("W12")
def test_the_evening_check_in_plans_the_rest_for_later(app):
    app.skip_first_run()
    app.add(REPORT)
    app.open(at="2026-11-30T21:45:00")
    app.tap("Check in")
    app.sees("How did today go?")
    app.tap("Finish")
    app.wait(lambda: app.has("tab", "Today") and not app.has("button", "Check in"), "the check-in card gone")


@pytest.mark.case("W13")
def test_tasks_are_still_there_after_closing_the_app(app):
    app.skip_first_run()
    app.add(REPORT)
    app.open()
    app.open_task("Write report")


@pytest.mark.case("W14")
def test_the_chosen_theme_is_remembered(app):
    app.skip_first_run()
    app.tab("You")
    app.tap("Look and feel", starts=True)
    app.tap("Forest", role="radio")
    app.open()
    app.tab("You")
    app.find("button", "Look and feel. Forest", starts=True)
