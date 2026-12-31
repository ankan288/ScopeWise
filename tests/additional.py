"""Extra review, keyboard, clipboard and version regression checks."""

from pathlib import Path
import shutil
import os, sys, subprocess, time, urllib.request, socket, tempfile
from playwright.sync_api import sync_playwright, expect
from browser_auth import register_owner
from er_cases import CASES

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
        str(root / "tests/cloud_fixture.py"),
        str(port),
    ],
    cwd=root / "api",
    env={
        **os.environ,
        "DATABASE_URL": os.getenv("TEST_DATABASE_URL", ""), "REQUIRE_POSTGRES": "false", "SMTP_HOST": "",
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

        def check_controls(screen):
            undersized = screen.locator(".cb").evaluate("""root =>
                [...root.querySelectorAll('button, a, summary, select')]
                  .filter(el => el.getClientRects().length && (el.offsetWidth < 44 || el.offsetHeight < 44))
                  .map(el => el.getAttribute('aria-label') || el.textContent)
            """)
            assert not undersized, undersized
            assert screen.evaluate("document.documentElement.scrollWidth <= innerWidth")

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
            btn("Login").first.click()
            page.locator('input[type="email"]').fill("invalid")
            page.locator("button.auth-submit").click()
            expect(page.locator("#auth-email")).to_be_focused()
            expect(page.locator("#auth-email")).to_have_attribute("aria-invalid", "true")
            page.goto(base)
            register_owner(page)
            say("Demo mode")
            page.emulate_media(color_scheme="light", reduced_motion="reduce")
            page.reload()
            app = page.locator(".cb")
            expect(app).to_have_attribute("data-palette", "sky")
            expect(app).to_have_attribute("data-theme", "light")
            def check_dashboard_palette(canvas):
                expect(app).to_have_css("background-color", canvas)
                expect(app.locator("header")).to_have_css("background-color", "rgb(0, 0, 0)")
                primary = app.locator(".entryfoot .primary")
                expect(primary).to_have_css("background-color", "rgb(109, 0, 26)")
                expect(primary).to_have_css("color", "rgb(255, 255, 255)")

            check_dashboard_palette("rgb(245, 245, 245)")
            expect(btn("Colour palette")).to_have_count(0)
            expect(btn("Switch to dark theme")).to_have_count(0)
            check_controls(page)
            click("Profile")
            page.get_by_role("menuitem", name="Your profile", exact=True).click()
            expect(btn("Light")).to_have_attribute("aria-pressed", "true")
            click("Dark")
            expect(btn("Dark")).to_have_attribute("aria-pressed", "true")
            expect(app).to_have_attribute("data-theme", "dark")
            page.reload()
            expect(app).to_have_attribute("data-theme", "dark")
            check_dashboard_palette("rgb(0, 0, 0)")
            expect(app).to_have_attribute("data-palette", "sky")
            page.set_viewport_size({"width": 360, "height": 780})
            click("Projects")
            expect(btn("Start a brief")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth<=360")
            check_controls(page)
            snap("empty-dashboard-dark")
            click("Start a brief")
            click("Profile")
            page.get_by_role("menuitem", name="Your profile", exact=True).click()
            click("Light")
            expect(btn("Light")).to_have_attribute("aria-pressed", "true")
            expect(app).to_have_attribute("data-theme", "light")
            page.keyboard.press("Escape")
            expect(page.locator("dialog[open]")).to_have_count(0)
            page.set_viewport_size({"width": 1440, "height": 940})
            print("Form focus, theme persistence and mobile empty state passed", flush=True)
            page.get_by_text("Import message or audio", exact=True).click()
            page.get_by_label("Import client file").set_input_files(
                {"name":"chat.txt","mimeType":"text/plain","buffer":b"Please add a menu"}
            )
            click("Append to message")
            expect(page.locator("#message")).to_have_value("Please add a menu")
            page.get_by_text("Import message or audio", exact=True).click()
            for bad in ["   ", "w" * 4001]:
                page.locator("#message").fill(bad)
                click("Analyse request")
                expect(page.get_by_role("alert")).to_be_visible()
                assert page.locator("#message").input_value() == bad
            click("Load example")
            click("Analyse request")
            expect(btn("Undo decision")).to_be_disabled()
            click("Confirm")
            click("Undo decision")
            say("Last decision undone")
            expect(btn("Undo decision")).to_be_disabled()
            expect(btn("Confirm")).to_be_visible()
            click("Edit")
            dialog = page.get_by_role("dialog")
            dialog.get_by_role("checkbox").check()
            original = dialog.get_by_label("Interpretation").input_value()
            dialog.get_by_label("Interpretation").fill(original + " Additional claim.")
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
            assert "design reference" not in page.evaluate(
                "navigator.clipboard.readText()"
            )
            print(
                "Input limits, edit recheck and clipboard overwrite passed", flush=True
            )
            review(2, ["Confirm"] * 3, 2)
            review(3, ["Confirm"] * 4, 0)
            estimate = page.get_by_text("Change estimate, negotiation & documents", exact=True)
            estimate.click()
            page.get_by_label("Requested change", exact=True).fill("Add checkout")
            page.get_by_label("Current total").fill("25000")
            page.get_by_label("Hourly rate").fill("500")
            page.get_by_label("Extra hours").fill("4")
            expect(page.locator("body")).to_contain_text("revised total INR 27000")
            click("Review risks & draft with AI")
            expect(page.locator("body")).to_contain_text("AI unavailable")
            estimate.click()
            for _ in range(2):
                click("Copy brief")
                draft = page.evaluate("navigator.clipboard.readText()")
                assert all(
                    k in draft
                    for k in (
                        "For client review",
                        "₹25,000",
                        "15 February 2027",
                        "Exclude online ordering",
                        "brand guide",
                        "phone link",
                    )
                )
            click("Edit project and client details")
            dialog.get_by_label("Project name").fill("Cancelled title")
            click("Cancel")
            click("Edit project and client details")
            expect(dialog.get_by_label("Project name")).to_have_value("Bakery website")
            dialog.get_by_label("Client name").fill("Asha Rao")
            dialog.get_by_label("Client email").fill("asha@example.org")
            click("Save details")
            expect(dialog).to_have_count(0)

            page.get_by_text("Private project files", exact=True).click()
            attach = page.get_by_label("Attach private file")
            expect(attach).to_be_enabled()
            attach.set_input_files({"name": "original.txt", "mimeType": "text/plain", "buffer": b"Original"})
            original = page.get_by_role("link", name="original.txt (1 KiB)")
            with page.expect_download() as transfer:
                original.click()
            assert transfer.value.path().read_bytes() == b"Original"
            page.once("dialog", lambda d: d.accept())
            click("Remove")
            expect(original).to_have_count(0)
            print("Private upload, download and removal passed", flush=True)
            # Follow the dashboard link without launching an external email client.
            from urllib.parse import unquote
            click("Client portal")
            pending = page.get_by_label("Approval link").input_value()
            page.once("dialog", lambda d: d.accept())
            click("Email review link")
            say("Invitation accepted by email provider.")
            print("Client invitation with simulated Resend passed", flush=True)
            click("Close")
            click("Projects")
            check_controls(page)
            click("Filter")
            click("Status")
            click("Draft")
            click("Remove Status filter")
            reminder = page.get_by_role("link", name="Draft reminder")
            href = unquote(reminder.get_attribute("href"))
            assert href.startswith("mailto:asha@example.org?") and pending in href
            page.once("dialog", lambda d: d.accept())
            click("Revoke link")
            expect(reminder).to_have_count(0)
            click("Open")
            say("Version 3 · Ready for client review")
            print("Reminder draft and revocation passed", flush=True)

            # Each new page below has a separate browser context.
            def respond(action, result, note):
                click("Client portal")
                url = page.get_by_label("Approval link").input_value()
                assert url.startswith(base + "/?portal=")
                expect(dialog).to_contain_text("only works on this computer")
                click("Copy portal link")
                assert page.evaluate("navigator.clipboard.readText()") == url
                click("Close")
                client = browser.new_page()
                client.on("pageerror", lambda error: errors.append(str(error)))
                client.set_viewport_size({"width": 390, "height": 844})
                client.goto(url)
                expect(client.locator(".sign-off .primary")).to_have_css("background-color", "rgb(255, 186, 0)")
                name = client.get_by_label("Your name")
                expect(name).to_be_visible()
                assert name.evaluate("el => parseFloat(getComputedStyle(el).borderTopWidth) > 0")
                assert client.evaluate("document.documentElement.scrollWidth <= innerWidth")
                if action == "Request changes":
                    for line in ("Online ordering remains excluded", "20 February 2027", "Revised total INR 35000"):
                        expect(client.locator(".brief")).to_contain_text(line)
                name.fill("Asha Rao")
                if action == "Request changes":
                    client.get_by_text("Review individual requirements", exact=True).click()
                    client.locator("select").first.select_option("Revise")
                client.set_viewport_size({"width": 360, "height": 800})
                check_controls(client)
                client.get_by_label("Notes or requested changes").fill(note)
                client.get_by_role("button", name=action, exact=True).click()
                expect(client.locator("body")).to_contain_text(result)
                client.reload()
                expect(client.locator("body")).to_contain_text(result)
                expect(client.get_by_label("Your name")).to_have_count(0)
                client.close()
                click("Refresh client response")
                return url

            respond(
                "Approve Version 3",
                "Approved by Asha Rao",
                "Confirmed. " * 160 + "Final note.",
            )
            say("Version 3 · Approved")
            with page.expect_download() as download:
                click("Export PDF")
            pdf = images / "approval.pdf"
            download.value.save_as(pdf)
            assert pdf.read_bytes().startswith(b"%PDF")
            if shutil.which("pdftotext"):
                contents = subprocess.check_output(
                    ["pdftotext", str(pdf), "-"], text=True
                )
                for expected in ("INR 25,000", "Asha Rao", "Final note."):
                    assert expected in contents, expected
            print("Isolated client approval and PDF passed", flush=True)
            click("Edit decisions")
            click("Edit")
            dialog.get_by_label("Interpretation").fill(
                "Bakery site with an online menu and contact page."
            )
            dialog.get_by_role("checkbox").check()
            click("Apply decision")
            page.get_by_role("checkbox").check()
            click("Save version 4")
            say("Version 4 · Ready for client review")
            expect(btn("Record approval")).to_be_enabled()
            print("Copy and edit of approved version passed", flush=True)
            page.set_viewport_size({"width": 360, "height": 800})
            page.evaluate(
                "Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true})"
            )
            btn("Copy brief").focus()
            page.keyboard.press("Enter")
            expect(page.get_by_label("Text to copy")).to_be_visible()
            page.keyboard.press("Escape")
            expect(dialog).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth<=360")
            page.set_viewport_size({"width": 1440, "height": 940})
            page.reload()
            # A saved message must not return as a draft and block Open.
            expect(page.locator("#message")).to_have_value("")
            click("Projects")
            page.get_by_label("Search projects or clients").fill("no-match-123")
            click("Clear search and filters")
            expect(page.get_by_label("Search projects or clients")).to_have_value("")
            page.get_by_label("Search projects or clients").fill("Asha Rao")
            click("Open")
            say("Version 4 · Ready for client review")
            for phrase, fields in [
                ("We don't need checkout", []),
                ("No need to rush", []),
                ("make an Android app", ["scope"]),
                ("Add delivery tracking", ["pages"]),
                ("Add a Bengali version", ["pages"]),
            ]:
                click("Add reply")
                page.locator("#message").fill(phrase)
                with page.expect_response(lambda r: "/v1/scope-creep" in r.url) as result:
                    click("Analyse reply")
                assert [a["field"] for a in result.value.json()["alerts"]] == fields
                if fields:
                    expect(page.get_by_role("region", name="Scope creep alerts")).to_contain_text(phrase)
                else:
                    expect(page.get_by_role("region", name="Scope creep alerts")).to_have_count(0)
                click("Discard draft")
                click("Discard")
            print("Custom reply alerts passed", flush=True)
            page.set_viewport_size({"width": 360, "height": 800})
            estimate.click()
            page.get_by_label("Requested change", exact=True).fill("Add online payments")
            page.get_by_label("Current total").fill("25000")
            page.get_by_label("Hourly rate").fill("1000")
            page.get_by_label("Extra hours").fill("10")
            page.get_by_label("Extra days").fill("5")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert estimate.evaluate("el => el.parentElement.scrollWidth <= el.parentElement.clientWidth + 1")
            click("Save change as version 5 for fresh approval")
            say("Version 5 · Ready for client review")
            expect(page.locator(".brief").last).to_contain_text("revised total INR 35000")
            page.set_viewport_size({"width": 1440, "height": 940})
            with page.expect_download() as change_pdf:
                click("Export PDF")
            pdf = images / "amendment.pdf"
            change_pdf.value.save_as(pdf)
            if shutil.which("pdftotext"):
                contents = " ".join(subprocess.check_output(
                    ["pdftotext", str(pdf), "-"], text=True
                ).split())
                for expected in ("Online ordering remains excluded", "20 February 2027", "Revised total INR 35000"):
                    assert expected in contents, expected
            print("Change order saved with fresh approval required", flush=True)
            url = respond(
                "Request changes", "Changes requested by Asha Rao", "Revise the menu"
            )
            expect(page.locator("body")).to_contain_text("Revise the menu")
            say("Version 5 · Changes requested")
            expect(page.locator("body")).to_contain_text("Revise —")
            expect(btn("Record approval")).to_be_disabled()
            expect(btn("Client portal")).to_have_count(0)
            click("Projects")
            page.once("dialog", lambda dialog: dialog.accept())
            page.route(
                "**/v1/projects/*",
                lambda r: r.fulfill(
                    status=503, json={"message": "Could not delete project."}
                ),
                times=1,
            )
            click("Delete Bakery website")
            expect(page.get_by_role("alert")).to_contain_text("Could not delete")
            page.once("dialog", lambda dialog: dialog.accept())
            click("Delete Bakery website")
            expect(page.locator("body")).to_contain_text("No saved projects yet")
            for index, (message, question, detail) in enumerate(CASES):
                if index:
                    click("Projects")
                click("New project")
                page.locator("#message").fill(message)
                click("Analyse request")
                expect(page.locator(".decision.active .chip")).to_have_text("unclear")
                say(question)
                expect(btn("Save version 1")).to_be_disabled()
                click("Keep open")
                expect(page.locator(".decision.active .detail")).to_contain_text(detail)
                click("Confirm")
                page.get_by_role("checkbox").check()
                click("Save version 1")
                expect(btn("Copy questions")).to_be_visible()
                expect(page.locator(".qtext").filter(has_text=question)).to_be_visible()
                click("Brief")
                expect(page.locator(".brief").last).to_contain_text(detail)
            print("English, Banglish and Bengali review and save passed", flush=True)
            page.goto(url)
            expect(page.get_by_role("alert")).to_contain_text("Approval link not found")
            print(
                "Request changes, failed delete, deletion and link retirement passed",
                flush=True,
            )
            assert not errors, errors
            print("PASS | keyboard clipboard fallback and phone layout", flush=True)
        finally:
            browser.close()
finally:
    proc.terminate()
    proc.wait(timeout=20)
    db_dir.cleanup()
