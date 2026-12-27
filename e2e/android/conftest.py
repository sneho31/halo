"""Connects to Appium, installs HALO on an emulator once, and gives every test an empty HALO.

HALO_APK=path        the APK to test (needed the first time; without it, the installed HALO is used)
HALO_EMULATOR=name   which emulator, when more than one is running (default emulator-5554)
APPIUM_URL=http://…  where Appium runs (default http://127.0.0.1:4723)
"""
import os
import urllib.request
from pathlib import Path

import pytest
from appium import webdriver
from appium.options.android import UiAutomator2Options

from halo_android import PACKAGE, HaloAndroid

URL = os.environ.get("APPIUM_URL", "http://127.0.0.1:4723")
DEVICE = os.environ.get("HALO_EMULATOR", "emulator-5554")


@pytest.fixture(scope="session")
def driver():
    # every test deletes HALO's data, so never on a real phone, where someone's own tasks may be
    assert DEVICE.startswith("emulator-"), f"These tests delete HALO's data and only run on an emulator, not on {DEVICE}."
    try:
        urllib.request.urlopen(f"{URL}/status", timeout=5).close()
    except OSError:
        pytest.exit(f"Appium doesn't answer on {URL}. Start it with: appium", returncode=2)
    options = UiAutomator2Options()
    options.udid = DEVICE
    options.no_reset = True
    options.auto_grant_permissions = False
    options.new_command_timeout = 300
    options.adb_exec_timeout = 120_000
    options.uiautomator2_server_install_timeout = 120_000
    options.uiautomator2_server_launch_timeout = 120_000
    driver = webdriver.Remote(URL, options=options)
    try:
        if apk := os.environ.get("HALO_APK"):
            if driver.is_app_installed(PACKAGE):
                driver.remove_app(PACKAGE)
            driver.install_app(str(Path(apk).resolve()), timeout=240_000)
        assert driver.is_app_installed(PACKAGE), "HALO isn't on the emulator. Give its APK in HALO_APK."
        # offline: HALO must not download a newer version of itself between two tests
        driver.execute_script("mobile: setConnectivity", {"wifi": False, "data": False})
        # HALO's animations never stop on some screens; the driver should not wait for them
        driver.update_settings({"waitForIdleTimeout": 0, "actionAcknowledgmentTimeout": 500})
        yield driver
    finally:
        driver.quit()


@pytest.fixture
def app(driver):
    halo = HaloAndroid(driver)
    halo.start_empty()
    return halo
