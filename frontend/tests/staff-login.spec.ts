import { expect, test } from "@playwright/test";

test("staff sign-in explains authenticator errors instead of showing a boolean", async ({ page }) => {
  let submitted: Record<string, unknown> | null = null;
  await page.route("**/api/operations-auth/login", (route) => {
    submitted = route.request().postDataJSON() as Record<string, unknown>;
    return route.fulfill({
      status: 403,
      json: {
        error: true,
        code: "MFA_REQUIRED",
        message: "A valid MFA code is required",
      },
    });
  });

  await page.goto("/staff-login");
  await page.getByRole("textbox", { name: "Username" }).fill("admin");
  await page.getByLabel("Password").fill("seven77");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.locator("form [role='alert']")).toHaveText(
    "Enter the current six-digit code from your authenticator app.",
  );
  expect(submitted).toMatchObject({ username: "admin", password: "seven77" });
});
