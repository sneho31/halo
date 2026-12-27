"""HALO in the browser, in the words of someone using it. Controls are found by role and name, as a screen reader does."""
import re
from datetime import datetime

from selenium.common.exceptions import ElementClickInterceptedException, StaleElementReferenceException, TimeoutException
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait

MONDAY = "2026-11-30T09:00:00"  # the same Monday the unit tests use
ZONE = "Asia/Dhaka"

# Moves the page's clock before HALO starts. The time still runs from there.
CLOCK = """(() => {
  const Real = Date, shift = new Real('%s').getTime() - Real.now();
  window.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
    static now() { return Real.now() + shift; }
  };
})();"""

# Is this element really the one you see? Other tabs stay in the page behind the open one, and Selenium calls them displayed.
ON_TOP = """
const e = arguments[0];
const top = () => {
  const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!hit && hit !== document.body && hit !== document.documentElement && (e.contains(hit) || hit.contains(e));
};
if (top()) return true;
e.scrollIntoView({ block: 'center', inline: 'center' });   // it may be further down, or under the bottom bar
return top();
"""


def quoted(text: str) -> str:
    """Text as an XPath string, also when it has quotes in it."""
    if '"' not in text:
        return f'"{text}"'
    return "concat(" + ", '\"', ".join(f'"{part}"' for part in text.split('"')) + ")"


def span(name: str) -> tuple[int, int]:
    """'Session 1 of 5, 9:30 – 10:15 AM, Planned' -> its start and end in minutes of the day."""
    a, a_half, b, b_half = re.search(r"(\d+:\d\d)(?: (AM|PM))? – (\d+:\d\d) (AM|PM)", name).groups()
    return minutes(f"{a} {a_half or b_half}"), minutes(f"{b} {b_half}")


def minutes(time: str) -> int:
    h, m, half = re.search(r"(\d+):(\d\d) (AM|PM)", time).groups()
    return (int(h) % 12 + (12 if half == "PM" else 0)) * 60 + int(m)


class HaloWeb:
    def __init__(self, driver, url: str):
        self.driver, self.url = driver, url
        self._clock = None

    # ---- the browser ----
    def open(self, path: str = "/", at: str = MONDAY):
        """Load HALO with its clock at this time. What was saved before stays, like closing and opening the app."""
        cdp = self.driver.execute_cdp_cmd
        cdp("Emulation.setTimezoneOverride", {"timezoneId": ZONE})
        if self._clock:
            cdp("Page.removeScriptToEvaluateOnNewDocument", {"identifier": self._clock})
        self._clock = cdp("Page.addScriptToEvaluateOnNewDocument", {"source": CLOCK % datetime.fromisoformat(at).isoformat()})["identifier"]
        self.driver.get(self.url + path)

    def wait(self, check, what: str, seconds: float = 20):
        try:
            return WebDriverWait(self.driver, seconds, 0.2, [StaleElementReferenceException]).until(lambda _: check())
        except TimeoutException:
            raise AssertionError(f"Not on the screen after {seconds} s: {what}") from None

    def _shown(self, xpath: str):
        """The match that is on top, or None."""
        for e in reversed(self.driver.find_elements(By.XPATH, xpath)):
            if e.is_displayed() and self.driver.execute_script(ON_TOP, e):
                return e
        return None

    # ---- looking ----
    @staticmethod
    def _control(role: str, name: str, starts: bool) -> str:
        """By its label, or by its words when it has no label. `starts`: the name only begins with this."""
        n = quoted(name)
        label, words = "translate(@aria-label, '\u00a0', ' ')", "normalize-space(translate(., '\u00a0', ' '))"  # times have a non-breaking space
        named = f"(starts-with({label}, {n}) or (not(@aria-label) and starts-with({words}, {n})))" if starts \
            else f"({label}={n} or (not(@aria-label) and {words}={n}))"
        return f"//*[@role='{role}' and {named}]"

    def find(self, role: str, name: str, starts: bool = False):
        path = self._control(role, name, starts)
        return self.wait(lambda: self._shown(path), f'{role} "{name}"')

    def has(self, role: str, name: str, starts: bool = False) -> bool:
        return self._shown(self._control(role, name, starts)) is not None

    def sees(self, text: str):
        """Wait until this text is on the screen."""
        path = f"//*[text()[contains(., {quoted(text)})]]"
        return self.wait(lambda: self._shown(path), f'text "{text}"')

    def names(self, role: str, starts: str) -> list[str]:
        """The names of all visible controls of this role that begin with this text."""
        found = self.driver.find_elements(By.XPATH, self._control(role, starts, True))
        return [(e.get_attribute("aria-label") or e.text).replace("\u00a0", " ") for e in found if e.is_displayed() and self.driver.execute_script(ON_TOP, e)]

    # ---- doing ----
    def tap(self, name: str, role: str = "button", starts: bool = False):
        path = self._control(role, name, starts)

        def click():
            e = self._shown(path)
            if e is None or e.get_attribute("aria-disabled") == "true":
                return False
            try:
                e.click()
                return True
            except ElementClickInterceptedException:  # still moving, or something is closing over it
                return False
        self.wait(click, f'{role} "{name}", ready to tap')

    def type_task(self, sentence: str):
        field = self.wait(lambda: self._shown("//*[@data-testid='add-field']"), "the Add field")
        field.click()
        field.send_keys(sentence)

    def rewrite(self, label: str, text: str):
        """Replace what is in a field and leave it, which saves it."""
        field = self.wait(lambda: self._shown(f"//input[@aria-label={quoted(label)}]"), f'field "{label}"')
        field.click()
        field.send_keys(Keys.CONTROL, "a")
        field.send_keys(text, Keys.ENTER)

    # ---- the ways through the app that many tests share ----
    def skip_first_run(self, at: str = MONDAY):
        """A new user who adds nothing yet: ends on an empty Today."""
        self.open(at=at)
        self.tap("Skip for now")
        self.find("tab", "Today")

    def add(self, sentence: str):
        """The + button, one sentence, Plan it."""
        self.tap("Add a task")
        self.type_task(sentence)
        self.tap("Plan it")
        self.wait(lambda: not self.has("button", "Plan it"), "the Add sheet closed")

    def tab(self, name: str):
        self.tap(name, role="tab")

    def open_task(self, title: str):
        self.tab("Tasks")
        self.tap(title, starts=True)
        self.find("button", "Whole task done")
