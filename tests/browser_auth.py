"""Enter the workspace through the public UI against an isolated demo database."""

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
    profile_btn = page.get_by_role("button", name="Profile", exact=True)
    expect(profile_btn).to_be_visible()
    if check_login:
        profile_btn.click()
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
        page.reload()
        expect(profile_btn).to_be_visible()
        expect(greeting).to_have_count(0)
