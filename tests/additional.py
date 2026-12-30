"""Extra review, keyboard, clipboard and version regression checks."""

from pathlib import Path
import os, sys, subprocess, time, urllib.request, socket
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
images = Path(os.environ.get("SCREENSHOTS", root / "test-output"))
images.mkdir(exist_ok=True)
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
base = f"http://127.0.0.1:{port}"
proc = subprocess.Popen(
    [
        os.getenv("API_PYTHON", sys.executable),
        "-m",
        "uvicorn",
        "app.main:app",
        "--host",
        "127.0.0.1",
        "--port",
        str(port),
        "--no-access-log",
    ],
    cwd=root / "api",
    env={**os.environ, "APP_MODE": "fixture"},
)
try:
    for _ in range(200):
        try:
            if urllib.request.urlopen(base + "/health", timeout=2).status == 200:
                break
        except OSError:
            time.sleep(0.25)
    else:
        raise RuntimeError("API failed to start")
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH"),
            args=["--no-sandbox"] if os.environ.get("CI_CONTAINER") else [],
        )
        page = browser.new_page(
            viewport={"width": 1440, "height": 940},
            permissions=["clipboard-read", "clipboard-write"],
        )
        page.set_default_timeout(35000)
        expect.set_options(timeout=35000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def snap(name):
            page.evaluate("document.fonts.ready")
            page.screenshot(
                path=images / (name + ".png"),
                full_page=True,
                timeout=95000,
                animations="disabled",
            )

        def btn(label):
            return page.get_by_role("button", name=label, exact=True)

        def click(label):
            btn(label).click()

        def say(text):
            expect(page.get_by_text(text, exact=True).last).to_be_visible()

        def review(v, actions, count):
            if v > 1:
                click("Add reply")
                click("Load next reply")
            click("Analyse request" if v == 1 else "Analyse reply")
            expect(btn("Save version " + str(v))).to_be_disabled()
            if v == 1:
                expect(page.locator("mark").first).to_be_visible()
                pass
            for action in actions:
                click(action)
            page.get_by_role("checkbox").check()
            click("Save version " + str(v))
            say(
                f"Version {v} · "
                + (
                    f"{count} open decision" + ("s" if count > 1 else "")
                    if count
                    else "Ready for client review"
                )
            )
            print(f"v{v}: blockers={count}", flush=True)


        try:
            page.goto(base)
            say("Demo mode")
            for bad in ["   ","w"*4001]:
                page.locator("#message").fill(bad)
                click("Analyse request")
                expect(page.get_by_role("alert")).to_be_visible()
                assert page.locator("#message").input_value()==bad
            click("Load bakery example")
            click("Analyse request")
            click("Edit")
            dialog=page.get_by_role("dialog")
            dialog.get_by_role("checkbox").check()
            original=dialog.get_by_label("Interpretation").input_value()
            dialog.get_by_label("Interpretation").fill(original+" Additional claim.")
            expect(btn("Apply decision")).to_be_disabled()
            dialog.get_by_label("Interpretation").fill(original)
            dialog.get_by_role("checkbox").check()
            click("Apply decision")
            for _ in range(3):
                click("Keep open")
            page.get_by_role("checkbox").check()
            click("Save version 1")
            say("Version 1 · 5 open decisions")
            click("Copy questions")
            assert "design reference" in page.evaluate("navigator.clipboard.readText()")
            page.get_by_label("Include Design reference").uncheck()
            click("Copy questions")
            assert "design reference" not in page.evaluate("navigator.clipboard.readText()")
            print("Input limits, edit recheck and clipboard overwrite passed",flush=True)
            review(2,["Confirm"]*3,2)
            review(3,["Confirm"]*4,0)
            for _ in range(2):
                click("Copy brief")
                draft=page.evaluate("navigator.clipboard.readText()")
                assert all(k in draft for k in ("For client review","₹25,000","15 February 2027","Exclude online ordering","brand guide","phone link"))
            click("Record approval")
            click("Client approved this version")
            click("Edit decisions")
            click("Edit")
            dialog.get_by_label("Interpretation").fill("Bakery site with an online menu and contact page.")
            dialog.get_by_role("checkbox").check()
            click("Apply decision")
            page.get_by_role("checkbox").check()
            click("Save version 4")
            say("Version 4 · Ready for client review")
            expect(btn("Record approval")).to_be_enabled()
            print("Copy and edit of approved version passed",flush=True)
            page.set_viewport_size({"width":360,"height":800})
            page.evaluate("Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true})")
            btn("Copy brief").focus()
            page.keyboard.press("Enter")
            expect(page.get_by_label("Text to copy")).to_be_visible()
            page.keyboard.press("Escape")
            expect(dialog).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth<=360")
            assert not errors,errors
            print("PASS | keyboard clipboard fallback and phone layout",flush=True)
        finally:
            browser.close()
finally:
    proc.terminate()
    proc.wait(timeout=20)
