"""Enter the workspace through the public UI against an isolated demo database."""

from base64 import b64decode

from playwright.sync_api import Page, expect


def check_icon_spacing(page: Page, count: int):
    inputs = page.locator(".input-icon-wrap input")
    expect(inputs).to_have_count(count)
    assert inputs.evaluate_all("""fields => fields.every(input => {
        const style = getComputedStyle(input)
        const box = input.getBoundingClientRect()
        const icon = input.parentElement.querySelector('.input-icon').getBoundingClientRect()
        const eye = input.parentElement.querySelector('.pw-toggle')
        return box.left + parseFloat(style.paddingLeft) >= icon.right + 6 &&
            (!eye || box.right - parseFloat(style.paddingRight) <= eye.getBoundingClientRect().left - 4)
    })"""), "Auth text must clear both the field icon and password toggle"


def register_owner(page: Page, *, check_login: bool = False):
    email = "reviewer@example.com"
    password = "FixtureOwner123"
    greeting = page.locator(".scopewise-preloader")
    expect(page.locator(".landing-nav-cta").first).to_be_visible()
    expect(greeting).to_have_count(0)
    page.locator(".landing-nav-cta").first.click()
    check_icon_spacing(page, 4)
    page.get_by_placeholder("Asha Rao").fill("Test Owner")
    page.locator('input[type="email"]').fill(email)
    page.get_by_placeholder("At least 8 characters, letter & number").fill(password)
    page.get_by_placeholder("Re-enter your password").fill(password)
    expect(greeting).to_have_count(0)
    page.get_by_role("button", name="Create Account", exact=True).click()
    expect(greeting).to_be_visible()
    expect(greeting).to_have_count(0, timeout=12000)
    setup = page.get_by_role("heading", name="Welcome to ScopeWise", exact=True)
    expect(setup).to_be_visible()
    if check_login:
        username = page.get_by_role("textbox", name="Username", exact=True)
        username.fill("test_owner")
        with page.expect_file_chooser() as picker:
            page.get_by_role("button", name="Upload", exact=True).click()
        picker.value.set_files({"name": "invalid.txt", "mimeType": "text/plain", "buffer": b"invalid"})
        expect(page.get_by_role("alert")).to_contain_text("PNG or JPG")
        page.get_by_label("Choose avatar").set_input_files({
            "name": "avatar.png", "mimeType": "image/png",
            "buffer": b64decode("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGP8z4AATAxEcQAz0QEHOoQ+uAAAAABJRU5ErkJggg=="),
        })
        expect(page.get_by_alt_text("Your avatar")).to_be_visible()
        page.get_by_role("button", name="Save and continue", exact=True).click()
    else:
        page.set_viewport_size({"width": 360, "height": 780})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.get_by_role("button", name="Skip", exact=True).click()
        page.set_viewport_size({"width": 1440, "height": 940})
    expect(setup).to_have_count(0)
    profile_btn = page.get_by_role("button", name="Profile", exact=True)
    expect(profile_btn).to_be_visible()
    if check_login:
        expect(profile_btn.locator("img")).to_be_visible()
        profile_btn.click()
        expect(page.get_by_text("@test_owner", exact=True)).to_be_visible()
        page.get_by_role("menuitem", name="Log out").click()
        page.get_by_role("button", name="Login", exact=True).first.click()
        check_icon_spacing(page, 2)
        page.locator('input[type="email"]').fill(email)
        page.get_by_placeholder("Enter your password").fill(password)
        expect(page.get_by_text("Forgot password?", exact=True)).to_have_count(0)
        expect(greeting).to_have_count(0)
        page.locator("button.auth-submit").click()
        expect(greeting).to_be_visible()
        expect(greeting).to_have_count(0, timeout=12000)
        expect(profile_btn).to_be_visible()
        expect(setup).to_have_count(0)
        page.reload()
        expect(profile_btn.locator("img")).to_be_visible()
        expect(setup).to_have_count(0)
        expect(profile_btn).to_be_visible()
        expect(greeting).to_have_count(0)
