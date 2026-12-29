"""Adding a task in plain words, changing it, finishing it, deleting it."""
import pytest

REPORT = "Write report by Friday, about 3 hours"


@pytest.mark.case("W04")
def test_a_sentence_fills_in_the_name_the_date_and_the_length(app):
    app.skip_first_run()
    app.tap("Add a task")
    app.type_task(REPORT)
    app.find("button", "What: Write report")
    app.find("button", "By when: Fri 4 Dec")
    app.find("button", "How long: 3 h")


@pytest.mark.case("W05")
def test_a_task_without_a_date_is_not_planned_until_it_has_one(app):
    app.skip_first_run()
    app.tap("Add a task")
    app.type_task("Read chapter 4")
    app.find("button", "By when: not set yet")
    app.tap("Plan it")
    app.sees("When is it due?")
    app.tap("Fri")
    app.tap("Plan it")
    app.open_task("Read chapter 4")


@pytest.mark.case("W06")
def test_the_work_is_spread_over_the_days_before_the_deadline(app):
    app.skip_first_run()
    app.add(REPORT)
    app.open_task("Write report")
    assert len(app.names("button", "Session ")) == 5
    app.find("button", "Monday 30 Nov: 1 h 15 m planned")
    app.find("button", "Friday 4 Dec: Kept free", starts=True)


@pytest.mark.case("W07")
def test_an_earlier_due_date_plans_the_task_again(app):
    app.skip_first_run()
    app.add(REPORT)
    app.open_task("Write report")
    app.tap("Edit task")
    app.tap("Tomorrow")
    app.find("button", "Due date, Tue 1 Dec")
    app.wait(lambda: not app.has("button", "Wednesday 2 Dec", starts=True), "no days after the new due date")


@pytest.mark.case("W08")
def test_a_finished_task_can_be_opened_again(app):
    app.skip_first_run()
    app.add(REPORT)
    app.tab("Tasks")
    app.sees("1 open · 0 done")
    app.tap("Mark done: Write report")
    app.sees("0 open · 1 done")
    app.tap("Done: Write report. Opens it again")
    app.sees("1 open · 0 done")


@pytest.mark.case("W09")
def test_a_deleted_task_is_gone(app):
    app.skip_first_run()
    app.add(REPORT)
    app.open_task("Write report")
    app.tap("Delete")
    app.sees("No tasks yet.")
