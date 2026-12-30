"""Enter the workspace through the public UI against an isolated demo database."""

from playwright.sync_api import Page, expect


def register_owner(page: Page, *, check_login: bool = False):
    email = "reviewer@example.com"
    password = "FixtureOwner123"
    page.locator(".landing-nav-cta").first.click()
    page.get_by_placeholder("Asha Rao").fill("Test Owner")
    page.locator('input[type="email"]').fill(email)
    page.get_by_placeholder("At least 8 characters, letter & number").fill(password)
    page.get_by_placeholder("Re-enter your password").fill(password)
    page.get_by_role("button", name="Create Account", exact=True).click()
    logout = page.get_by_role("button", name="Log out", exact=True)
    expect(logout).to_be_visible()
    if check_login:
        logout.click()
        page.get_by_role("button", name="Login", exact=True).first.click()
        page.locator('input[type="email"]').fill(email)
        page.get_by_placeholder("Enter your password").fill(password)
        expect(page.get_by_text("Forgot password?", exact=True)).to_have_count(0)
        page.locator("button.auth-submit").click()
        expect(logout).to_be_visible()
        page.reload()
        expect(logout).to_be_visible()
