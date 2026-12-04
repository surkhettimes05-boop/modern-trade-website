import { expect, test } from "@playwright/test";

const storeId = "30000000-0000-4000-8000-000000000001";
const orderId = "50000000-0000-4000-8000-000000000001";
const collectionId = "60000000-0000-4000-8000-000000000001";
const origin = new URL(process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3032").origin;

test("staff reconcile counted COD cash and explain a discrepancy", async ({ page }) => {
  await page.context().addCookies([
    { name: "ops_session", value: "test-session", url: origin, httpOnly: true, sameSite: "Lax" },
    { name: "csrf_token", value: "cash-csrf", url: origin },
  ]);
  await page.route("**/api/operations-auth/session", (route) => route.fulfill({ json: {
    authenticated: true,
    user: { id: "10000000-0000-4000-8000-000000000001", name: "Store Manager", username: "manager" },
    role: { key: "store_manager", name: "Store manager", level: 3 },
    capabilities: ["dashboard.read", "reconciliation.manage"],
    scope: { type: "STORE", storeIds: [storeId] },
    storeAssignment: { id: storeId, name: "Birendranagar", code: "BIR", currencyCode: "NPR", locale: "en-NP", timezone: "Asia/Kathmandu" },
  } }));
  let settled = false;
  await page.route("**/api/web-orders/cod-collections?*", (route) => {
    expect(new URL(route.request().url()).searchParams.get("store_id")).toBe(storeId);
    return route.fulfill({ json: { items: settled ? [] : [{
      id: collectionId, order_id: orderId, order_number: "COD-TEST-1", store_id: storeId,
      collected_amount: "120.00", currency: "NPR", collected_at: new Date().toISOString(),
      status: "UNSETTLED", counted_amount: null, variance: null, reason: null,
    }], total: settled ? 0 : 1 } });
  });
  await page.route(`**/api/web-orders/${orderId}/cod-settlement`, (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe("cash-csrf");
    expect(route.request().postDataJSON()).toMatchObject({ counted_amount: 119, reason: "One rupee missing" });
    settled = true;
    return route.fulfill({ status: 201, json: { status: "DISCREPANCY", variance: "-1.00" } });
  });

  await page.goto("/operations/cod-cash");
  await expect(page.getByRole("heading", { name: "COD cash reconciliation" })).toBeVisible();
  await expect(page.getByText("COD-TEST-1")).toBeVisible();
  await page.getByLabel("Physical cash counted (NPR)").fill("119.00");
  await page.getByRole("button", { name: "Record cash count" }).click();
  await expect(page.getByText("Explain the cash difference before recording it.")).toBeVisible();
  await page.getByLabel("Reason for a difference").fill("One rupee missing");
  await page.getByRole("button", { name: "Record cash count" }).click();
  await expect(page.getByRole("status")).toContainText("DISCREPANCY");
  await expect(page.locator("article").filter({ hasText: "COD-TEST-1" })).toHaveCount(0);
});
