"""HALO on Android, in the words of someone using it. Things are found by their label or their words, as TalkBack reads them."""
import time
from datetime import date, timedelta

from appium.webdriver.common.appiumby import AppiumBy
from appium.webdriver.extensions.android.nativekey import AndroidKey
from selenium.common.exceptions import StaleElementReferenceException

PACKAGE = "com.sneho31.halo"


def day_ahead(days: int) -> str:
    """A date in words, like '2 January'. The emulator runs on the real date, so the tests count from today."""
    d = date.today() + timedelta(days=days)
    return f"{d.day} {d:%B}"


class HaloAndroid:
    def __init__(self, driver):
        self.driver = driver

    # ---- the phone ----
    def home(self):
        self.driver.press_keycode(AndroidKey.HOME)
        time.sleep(1)

    def start_empty(self):
        self.home()  # also closes the notifications, if a test left them open
        self.driver.terminate_app(PACKAGE)
        self.driver.execute_script("mobile: clearApp", {"appId": PACKAGE})
        self.driver.activate_app(PACKAGE)

    def restart(self):
        self.driver.terminate_app(PACKAGE)
        self.driver.activate_app(PACKAGE)

    # ---- looking ----
    def _look(self, name: str, starts: bool = False):
        path = f'//*[starts-with(@content-desc, "{name}") or starts-with(@text, "{name}")]' if starts else f'//*[@content-desc="{name}" or @text="{name}"]'
        found = self.driver.find_elements(AppiumBy.XPATH, path)
        return found[-1] if found else None

    def find(self, name: str, starts: bool = False, seconds: float = 40):
        end = time.time() + seconds
        while time.time() < end:
            if e := self._look(name, starts):
                return e
            time.sleep(0.4)
        raise AssertionError(f'Not on the screen after {seconds} s: "{name}"')

    def gone(self, name: str, starts: bool = False, seconds: float = 20):
        end = time.time() + seconds
        while time.time() < end:
            if self._look(name, starts) is None:
                return
            time.sleep(0.4)
        raise AssertionError(f'Still on the screen after {seconds} s: "{name}"')

    # ---- doing ----
    def tap(self, name: str, starts: bool = False):
        for _ in range(3):
            try:
                self.find(name, starts).click()
                return
            except StaleElementReferenceException:  # the screen changed between looking and tapping
                continue
        raise AssertionError(f'"{name}" kept changing')

    def allow(self):
        """Android's own question. It ignores taps while it is still sliding in, so tap until it is gone."""
        button = "com.android.permissioncontroller:id/permission_allow_button"
        end, asked = time.time() + 40, False
        while time.time() < end:
            if found := self.driver.find_elements(AppiumBy.ID, button):
                asked = True
                try:
                    found[0].click()
                except StaleElementReferenceException:
                    pass
            elif asked:
                return
            time.sleep(0.5)
        raise AssertionError("Android's permission question " + ("didn't close" if asked else "never came"))

    def type_task(self, sentence: str):
        end = time.time() + 40
        while time.time() < end:
            # the text box itself: the question above it has the same name
            if boxes := self.driver.find_elements(AppiumBy.CLASS_NAME, "android.widget.EditText"):
                try:
                    boxes[0].click()
                    boxes[0].send_keys(sentence)
                    if boxes[0].text == sentence:
                        return
                    boxes[0].clear()
                except StaleElementReferenceException:
                    pass
            time.sleep(0.4)
        raise AssertionError(f'Could not type "{sentence}"')

    # ---- shared ways through the app ----
    def skip_first_run(self):
        self.tap("Skip for now")
        self.find("Your plan for today will appear here.")

    def add(self, sentence: str):
        self.tap("Add a task")
        self.type_task(sentence)
        self.tap("Plan it")
        self.gone("Plan it")
