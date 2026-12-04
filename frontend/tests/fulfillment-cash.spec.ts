import { expect, test } from "@playwright/test";

const pickupId = "50000000-0000-4000-8000-000000000001";
const deliveryId = "50000000-0000-4000-8000-000000000002";
const storeId = "30000000-0000-4000-8000-000000000001";
const origin = new URL(process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3032").origin;

test("store staff count COD cash before completing pickup and delivery", async ({ page }) => {
  await page.context().addCookies([
    { name: "ops_session", value: "test-session", url: origin, httpOnly: true, sameSite: "Lax" },
    { name: "csrf_token", value: "cash-csrf", url: origin },
  ]);
  await page.route("**/api/operations-auth/session", (route) => route.fulfill({ json: {
    authenticated: true,
    user: { id: "10000000-0000-4000-8000-000000000001", name: "Store Manager", username: "manager" },
    role: { key: "store_manager", name: "Store manager", level: 3 },
    capabilities: ["dashboard.read", "orders.read", "orders.fulfil"],
    scope: { type: "STORE", storeIds: [storeId] },
    storeAssignment: { id: storeId, name: "Birendranagar", code: "BIR", currencyCode: "NPR", locale: "en-NP", timezone: "Asia/Kathmandu" },
  } }));
  const orders = [
    { id: pickupId, order_number: "PICKUP-TEST", status: "READY", delivery_type: "PICKUP", payment_method: "COD", payment_status: "PENDING", total_amount: "120.00", currency: "NPR", items: [{ id: "1", sku: "RICE", product_name: "Rice", quantity: 1 }] },
    { id: deliveryId, order_number: "DELIVERY-TEST", status: "OUT_FOR_DELIVERY", delivery_type: "DELIVERY", payment_method: "COD", payment_status: "PENDING", total_amount: "85.50", currency: "NPR", items: [{ id: "2", sku: "TEA", product_name: "Tea", quantity: 1 }] },
  ];
  const received: Array<Record<string, unknown>> = [];
  await page.route("**/api/web-orders?*", (route) => route.fulfill({ json: orders }));
  await page.route("**/api/web-orders/*/status", (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe("cash-csrf");
    const payload = route.request().postDataJSON() as Record<string, unknown>;
    received.push(payload);
    const id = new URL(route.request().url()).pathname.split("/").at(-2);
    const order = orders.find((entry) => entry.id === id);
    if (order) order.status = String(payload.status);
    return route.fulfill({ json: { ...order, payment_status: "PAID" } });
  });

  await page.goto("/operations/orders");
  const pickup = page.locator("article").filter({ hasText: "PICKUP-TEST" });
  await expect(pickup.getByRole("button", { name: "Complete pickup" })).toBeVisible();
  await pickup.getByRole("button", { name: "Complete pickup" }).click();
  const dialog = page.getByRole("dialog", { name: "Record COD cash" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Cash received (NPR)").fill("100.00");
  await expect(dialog.getByRole("button", { name: "Confirm cash & complete" })).toBeDisabled();
  await dialog.getByLabel("Cash received (NPR)").fill("120.00");
  await dialog.getByRole("button", { name: "Confirm cash & complete" }).click();
  await expect(dialog).toHaveCount(0);
  expect(received[0]).toMatchObject({ status: "DELIVERED", cod_received: true, cod_collected_amount: 120 });

  const delivery = page.locator("article").filter({ hasText: "DELIVERY-TEST" });
  await delivery.getByRole("button", { name: "Complete delivery" }).click();
  await dialog.getByLabel("Cash received (NPR)").fill("85.50");
  await dialog.getByRole("button", { name: "Confirm cash & complete" }).click();
  await expect(dialog).toHaveCount(0);
  expect(received[1]).toMatchObject({ status: "DELIVERED", cod_received: true, cod_collected_amount: 85.5 });
});
