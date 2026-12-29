"""The first minutes with HALO."""
import pytest

from halo_web import span


@pytest.mark.case("W01")
def test_a_new_user_adds_a_first_task_and_sees_it_on_today(app):
    app.open()
    app.sees("Hi, I'm HALO.")
    app.tap("Add my first task")
    app.type_task("Write report by Friday, about 3 hours")
    app.tap("Plan it")
    app.find("heading", 'Done. I planned 5 sessions for "Write report".')
    app.tap("Later")
    app.tap("Not now")  # reminders
    app.sees("Keep your plan safe?")
    app.tap("Not now")
    app.find("tab", "Today")
    app.find("button", "Write report", starts=True)


@pytest.mark.case("W02")
def test_the_plan_keeps_work_hours_free_after_the_three_questions(app):
    app.open(at="2026-11-30T07:00:00")  # early: sessions that start within an hour are never moved
    app.tap("Add my first task")
    app.type_task("Write report by Friday, about 3 hours")
    app.tap("Plan it")
    app.tap("Yes, 3 quick questions")
    app.sees("When do you usually sleep?")
    app.tap("Next")
    for day in ("Mon", "Tue", "Wed", "Thu", "Fri"):
        app.tap(day)
    app.find("button", "Starts, 9:00 AM")
    app.find("button", "Ends, 5:00 PM")
    app.tap("Next")
    app.tap("Definitely a morning person", role="radio")
    app.tap("Done")
    app.tap("Not now")  # reminders
    app.sees("Keep your plan safe?")
    app.tap("Not now")
    app.open_task("Write report")
    sessions = app.wait(lambda: app.names("button", "Session "), "the sessions")
    assert all(end <= 9 * 60 or start >= 17 * 60 for start, end in map(span, sessions)), sessions


@pytest.mark.case("W03")
def test_skipping_leads_to_an_empty_today(app):
    app.skip_first_run()
    app.sees("Your plan for today will appear here.")
