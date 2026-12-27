"""Shared by both suites: a picture of the screen is saved for every test that fails."""
import re
from pathlib import Path

import pytest

RESULTS = Path(__file__).parent / "results"


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    report = (yield).get_result()
    app = item.funcargs.get("app") if hasattr(item, "funcargs") else None
    if report.when == "call" and report.failed and app is not None:
        RESULTS.mkdir(exist_ok=True)
        name = re.sub(r"\W+", "-", item.name).strip("-")
        app.driver.save_screenshot(str(RESULTS / f"{name}.png"))
