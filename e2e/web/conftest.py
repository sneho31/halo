"""Builds HALO's web version once, serves it, and gives every test a fresh Chrome with an empty HALO.

HALO_URL=https://...   test a site that is already running (the deployed one, for example)
REUSE_BUILD=1          use the build from the last run in web-build/
HEADED=1               show the browser
"""
import os
import shutil
import subprocess
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
from selenium import webdriver

from halo_web import HaloWeb

ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / "web-build"


class Site(SimpleHTTPRequestHandler):
    """Static files, with index.html for every address inside the app and the two headers the database needs."""
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".wasm": "application/wasm"}

    def end_headers(self):
        self.send_header("Cross-Origin-Embedder-Policy", "credentialless")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        super().end_headers()

    def translate_path(self, path):
        file = super().translate_path(path)
        return file if os.path.isfile(file) else str(BUILD / "index.html")

    def log_message(self, *args):
        pass


@pytest.fixture(scope="session")
def base_url():
    if given := os.environ.get("HALO_URL"):
        yield given.rstrip("/")
        return
    if not (os.environ.get("REUSE_BUILD") and (BUILD / "index.html").exists()):
        subprocess.run([shutil.which("npx"), "expo", "export", "--platform", "web", "--output-dir", str(BUILD)],
                       cwd=ROOT, check=True, env={**os.environ, "CI": "1"})
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Site, directory=str(BUILD)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://localhost:{server.server_port}"
    server.shutdown()


@pytest.fixture
def app(base_url):
    options = webdriver.ChromeOptions()
    if not os.environ.get("HEADED"):
        options.add_argument("--headless=new")
    options.add_argument("--window-size=520,1000")
    options.add_argument("--force-prefers-reduced-motion")
    options.add_argument("--lang=en-US")
    driver = webdriver.Chrome(options=options)  # a new, empty profile each time: no data left from another test
    try:
        yield HaloWeb(driver, base_url)
    finally:
        driver.quit()
