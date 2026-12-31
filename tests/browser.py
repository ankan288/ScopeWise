"""An actual Chromium session against the built React app and FastAPI."""

from pathlib import Path
import os, sys, subprocess, time, urllib.request, socket, tempfile
from playwright.sync_api import sync_playwright, expect
from browser_auth import register_owner

root = Path(__file__).resolve().parents[1]
images = Path(os.environ.get("SCREENSHOTS", root / "test-output"))
images.mkdir(exist_ok=True)
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
base = f"http://127.0.0.1:{port}"
db_dir = tempfile.TemporaryDirectory()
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
    env={
        **os.environ,
        "DATABASE_URL": "", "REQUIRE_POSTGRES": "false", "SMTP_HOST": "",
        "RESEND_API_KEY": "", "R2_BUCKET": "",
        "APP_MODE": "fixture",
        "SCOPEWISE_DB_PATH": str(Path(db_dir.name) / "browser.db"),
    },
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

        recording = os.getenv("RECORD_DEMO") == "1"

        def caption(message):
            if not recording:
                return
            page.evaluate("""message => {
                let tag = document.getElementById('demo-caption')
                if (!tag) {
                    tag = document.createElement('div')
                    tag.id = 'demo-caption'
                    tag.style.cssText = 'position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:99999;white-space:nowrap;background:#0f2142;color:white;padding:10px 22px;border-radius:10px;font:600 19px system-ui;pointer-events:none'
                    document.body.appendChild(tag)
                }
                tag.textContent = 'ScopeWise  /  Fixture demo     •     ' + message
            }""", message)
            page.wait_for_timeout(2300)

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
            if recording:
                page.wait_for_timeout(330)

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
                snap("02-review")
                caption("Check each suggestion against the client’s words")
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
            expect(page.locator(".glass-render")).to_be_visible()
            page.wait_for_function("""Array.from(document.querySelectorAll('.sw-sky canvas')).filter(
                c => c.getContext('2d').getImageData(1,1,1,1).data[3] > 0).length === 2""")
            click("Try an example")
            page.wait_for_function("Number(getComputedStyle(document.querySelector('.sw-day')).opacity) > 0.95")
            click("Review the brief")
            say("Online payments")
            click("Preview the change")
            say("Revised quote · ₹35,000")
            click("Approve sample")
            say("Sample approved")
            click("Replay")
            expect(btn("Review the brief")).to_be_visible()
            page.evaluate("window.scrollTo(0, 0)")
            register_owner(page, check_login=True)
            if recording:
                session = page.context.storage_state()
                page.close()
                page = browser.new_page(
                    storage_state=session,
                    viewport={"width": 1440, "height": 940},
                    record_video_size={"width": 1440, "height": 940},
                    record_video_dir=str(images / "video"),
                    permissions=["clipboard-read", "clipboard-write"],
                )
                page.goto(base)
            say("Demo mode")
            caption("Turn a client message into an agreed brief")
            snap("01-intake")
            if not recording:
                click("Analyse request")
                say("Enter a message or load the bakery example.")
            assert page.get_by_role("textbox", name="Client request", exact=True).is_visible()
            click("Load example")
            caption("Start with a bakery website request")
            review(1, ["Confirm", "Keep open", "Keep open", "Keep open"], 5)
            snap("03-questions")
            caption("Resolve five open decisions with the client")
            page.get_by_label("Include Design reference").uncheck()
            click("Copy questions")
            copied = page.evaluate("navigator.clipboard.readText()")
            assert "design reference" not in copied and "currency" in copied
            click("Brief")
            expect(btn("Record approval")).to_be_disabled()
            review(2, ["Confirm"] * 3, 2)
            caption("Two decisions remain after the first reply")
            review(3, ["Confirm"] * 4, 0)
            caption("Version 3 is ready to share")
            click("Copy brief")
            assert "₹25,000" in page.evaluate("navigator.clipboard.readText()")
            click("Record approval")
            click("Client approved this version")
            expect(
                page.get_by_role("heading", name="Version 3 · Approved", exact=True)
            ).to_be_visible()
            snap("04-approved")
            caption("Record the client’s external approval")
            # Exercise both ways of flagging the deposit request.
            click("Add reply")
            click("Load next reply")
            click("Analyse reply")
            click("Flag dispute")
            page.get_by_role("checkbox").check()
            expect(btn("Save version 4")).to_be_enabled()
            click("Discard draft")
            click("Discard")
            say("Version 3 · Approved")
            review(4, ["Mark disputed"], 1)
            snap("05-dispute")
            if recording:
                caption("A new deposit request conflicts with the approved scope")
                click("Brief")
                expect(btn("Record approval")).to_be_disabled()
                caption("Resolve the change before approving the next version")
                video = page.video
                page.close()
                video.save_as(str(images / "ScopeWise.webm"))
                sys.exit(0)
            click("Brief")
            expect(btn("Record approval")).to_be_disabled()
            review(5, ["Confirm"], 0)
            expect(btn("Record approval")).to_be_enabled()
            click("History")
            page.get_by_role("combobox").select_option("2")
            expect(
                page.get_by_role("heading", name="Version 3 · Approved", exact=True)
            ).to_be_visible()
            page.get_by_role("combobox").select_option("0")
            expect(
                page.get_by_role(
                    "heading", name="Version 1 · Draft · 5 open", exact=True
                )
            ).to_be_visible()
            click("Edit decisions")
            click("Edit")
            d = page.get_by_role("dialog")
            d.get_by_label("Client question").fill("Which website do you need?")
            d.get_by_role("checkbox").check()
            click("Apply decision")
            page.get_by_role("checkbox").check()
            click("Save version 6")
            say("Version 6 · Ready for client review")
            click("Reset")
            click("Reset session")
            page.set_viewport_size({"width": 360, "height": 800})
            snap("06-phone")
            print("History and reset passed", flush=True)
            assert page.evaluate("document.documentElement.scrollWidth<=360")
            msg = "Build a garden centre website. <b>Fictional</b>"
            page.locator("#message").fill(msg)
            click("Analyse request")
            say(
                "Demo suggestions cover the bakery example only. Review this message manually."
            )
            assert page.locator("article b").count() == 0
            click("Edit")
            d = page.get_by_role("dialog")
            d.get_by_label("Status").select_option("confirmed")
            d.get_by_label("Interpretation").fill("A garden centre website.")
            d.get_by_label("Exact quote 1").fill("made up")
            d.get_by_role("checkbox").check()
            expect(btn("Apply decision")).to_be_disabled()
            d.get_by_label("Exact quote 1").fill("Build a garden centre website.")
            d.get_by_role("checkbox").check()
            click("Apply decision")
            assert page.evaluate("document.documentElement.scrollWidth<=360")
            page.get_by_role("checkbox").check()
            page.route("**/v1/check", lambda r: r.abort())
            click("Save version 1")
            expect(page.get_by_role("alert")).to_contain_text("Save again")
            page.unroute("**/v1/check")
            page.route(
                "**/v1/projects",
                lambda r: r.fulfill(
                    status=503, json={"message": "Project storage is unavailable."}
                ),
                times=1,
            )
            click("Save version 1")
            expect(page.get_by_role("alert")).to_contain_text("storage is unavailable")
            expect(page.get_by_role("checkbox")).to_be_checked()
            click("Save version 1")
            say("Version 1 · 5 open decisions")
            page.evaluate(
                "Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true})"
            )
            click("Copy questions")
            expect(page.get_by_label("Text to copy")).to_have_value(
                __import__("re").compile("Before I estimate")
            )
            click("Close")
            click("Add reply")
            page.locator("#message").fill("We sell plants.")
            page.route("**/v1/analyze", lambda route: route.abort())
            click("Analyse reply")
            say("No verified response from the server. Your work is still here.")
            say("We sell plants.")
            click("Discard draft")
            click("Discard")
            say("Version 1 · 5 open decisions")
            page.reload()
            say("Start a new brief")
            assert page.locator("#message").input_value() == ""
            page.unroute("**/v1/analyze")
            page.evaluate("""() => {
                const original = window.fetch;
                window.fetch = (url, opts) => {
                    if (!url.endsWith('/v1/analyze')) return original(url, opts);
                    const req = JSON.parse(opts.body);
                    return new Promise(resolve => window.finishLate=()=>resolve(new Response(
                      JSON.stringify({...req,changes:[],warnings:[]}))));
                }
            }""")
            click("Load example")
            click("Analyse request")
            page.wait_for_function("typeof window.finishLate==='function'")
            click("Reset")
            click("Reset session")
            page.evaluate("window.finishLate()")
            page.wait_for_timeout(200)
            say("Start a new brief")
            assert page.locator("#message").input_value() == ""
            assert not errors, errors
            # Reproduce a provider cooldown returned by the async job, then a
            # failed retry. Use the signed-in test context without live API keys.
            limited_context = browser.new_context(storage_state=page.context.storage_state())
            limited = limited_context.new_page()
            limited.set_viewport_size({"width": 385, "height": 830})
            limited.route("**/health", lambda route: route.fulfill(json={"mode":"live","live_ready":True}))
            limited.route("**/v1/analyze", lambda route: route.fulfill(
                status=202, json={"job_id":"b"*32,"status":"queued"}))
            limited.route("**/v1/jobs/*", lambda route: route.fulfill(
                status=429, headers={"X-Job-Complete":"1","Retry-After":"2"},
                json={"message":"AI is busy."}))
            limited.goto(base)
            expect(limited.locator("#message")).to_be_visible()
            expect(limited.locator(".workspace-nav .mode")).to_have_count(0)
            limited.locator("#message").fill(
                "Build a website like Amazon with all its features within two days. My budget is ₹500.")
            limited.get_by_role("button", name="Analyse request", exact=True).click()
            expect(limited.locator("body")).to_contain_text("Limited analysis")
            expect(limited.locator("body")).to_contain_text("Feasibility risk")
            expect(limited.locator("button.rowtitle").filter(has_text="Launch date")).to_contain_text("unclear", ignore_case=True)
            expect(limited.locator("button.rowtitle").filter(has_text="Content owner")).to_contain_text("missing", ignore_case=True)
            scope = limited.locator("button.rowtitle").filter(has_text="Website scope")
            if scope.get_attribute("aria-expanded") != "true":
                scope.click()
            detail = limited.locator("#decision-scope")
            expect(detail).to_be_visible()
            scope.locator("svg").click()
            expect(scope).to_have_attribute("aria-expanded", "false")
            expect(detail).to_have_count(0)
            scope.focus()
            scope.press("Enter")
            expect(scope).to_have_attribute("aria-expanded", "true")
            expect(detail).to_be_visible()
            budget = limited.locator("button.rowtitle").filter(has_text="Budget")
            budget.click()
            expect(scope).to_have_attribute("aria-expanded", "false")
            expect(limited.locator(".decision.active")).to_contain_text("₹500")
            limited.get_by_role("button", name="Confirm", exact=True).click()
            limited.on("dialog", lambda dialog: dialog.accept())
            limited.get_by_role("button", name="Retry analysis", exact=True).click()
            expect(limited.locator("body")).to_contain_text("Retry failed")
            expect(budget).to_contain_text("confirmed", ignore_case=True)
            # A successful retry must keep the budget already confirmed by the user.
            limited.unroute("**/v1/analyze")

            def recover(route):
                payload = route.request.post_data_json
                quote = "My budget is ₹500."
                route.fulfill(json={
                    "request_id": payload["request_id"], "base_version": 0, "warnings": [],
                    "changes": [{"field": "budget", "status": "pending_review", "value": quote,
                                 "reason": "Client budget", "evidence": [{"source": "m0", "quote": quote}]}],
                })

            limited.route("**/v1/analyze", recover)
            limited.get_by_role("button", name="Retry analysis", exact=True).click()
            expect(limited.get_by_text("Retry analysis", exact=True)).to_have_count(0)
            expect(limited.locator("body")).not_to_contain_text("Limited analysis")
            expect(budget).to_contain_text("confirmed", ignore_case=True)
            assert limited.evaluate("document.documentElement.scrollWidth <= innerWidth")
            limited_context.close()
            print(
                "PASS | browser journey, clipboard, history, conflict, manual, mobile, outage, refresh",
                flush=True,
            )
        except Exception:
            print("JS errors", errors, flush=True)
            print(page.locator("body").inner_text()[:1500], flush=True)
            import traceback

            traceback.print_exc()
            raise
        finally:
            browser.close()
finally:
    proc.terminate()
    proc.wait(timeout=20)
    db_dir.cleanup()
