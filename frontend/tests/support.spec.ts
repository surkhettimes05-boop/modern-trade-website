import { expect, test } from "@playwright/test";

const ticketId = "50000000-0000-4000-8000-000000000001";
const orderId = "60000000-0000-4000-8000-000000000001";
const createdAt = "2026-12-04T04:00:00.000Z";
const testOrigin = new URL(process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3032").origin;

test("customer files a linked return review request and follows the reply", async ({ page }) => {
  await page.context().addCookies([{ name: "customer_csrf", value: "support-csrf", url: testOrigin }]);
  let ticket: Record<string, unknown> | null = null;
  let reply: Record<string, unknown> | null = null;
  await page.route("**/api/customer/support/tickets**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname.endsWith("/messages") && method === "POST") {
      expect(route.request().headers()["x-csrf-token"]).toBe("support-csrf");
      reply = { id: "70000000-0000-4000-8000-000000000001", sender_type: "CUSTOMER", message: route.request().postDataJSON().message, created_at: createdAt };
      return route.fulfill({ status: 201, json: reply });
    }
    if (method === "POST") {
      expect(route.request().headers()["x-csrf-token"]).toBe("support-csrf");
      expect(route.request().postDataJSON()).toMatchObject({ category: "RETURN", order_id: orderId });
      ticket = { id: ticketId, ticket_id: "SUP-TEST", subject: "Damaged item", description: "The item arrived damaged and needs review.", category: "RETURN", status: "OPEN", order_id: orderId, created_at: createdAt };
      return route.fulfill({ status: 201, json: ticket });
    }
    if (url.pathname.endsWith(ticketId)) return route.fulfill({ json: { ...ticket, messages: reply ? [reply] : [] } });
    return route.fulfill({ json: ticket ? [ticket] : [] });
  });

  await page.goto(`/account/support?order_id=${orderId}`);
  await expect(page.getByRole("heading", { name: "Support requests" })).toBeVisible();
  await page.getByLabel("Category").selectOption("RETURN");
  await page.getByLabel("Subject").fill("Damaged item");
  await page.getByLabel("What happened?").fill("The item arrived damaged and needs review.");
  await page.getByRole("button", { name: "Submit request" }).click();
  await expect(page.getByRole("status")).toContainText("SUP-TEST");
  await page.getByLabel("Add a message").fill("Please review the item.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByLabel("Selected support request")).toContainText("Please review the item.");
});

test("scoped staff can review a ticket, reply, and close it", async ({ page }) => {
  await page.context().addCookies([
    { name: "ops_session", value: "test-session", url: testOrigin, httpOnly: true, sameSite: "Lax" },
    { name: "csrf_token", value: "staff-csrf", url: testOrigin },
  ]);
  await page.route("**/api/operations-auth/session", (route) => route.fulfill({ json: {
    authenticated: true,
    user: { id: "10000000-0000-4000-8000-000000000001", username: "manager", name: "Store Manager" },
    role: { key: "store_manager", name: "Store manager", level: 3 },
    capabilities: ["dashboard.read", "customers.read", "customers.manage"],
    scope: { type: "STORE", storeIds: ["30000000-0000-4000-8000-000000000001"] },
    storeAssignment: { id: "30000000-0000-4000-8000-000000000001", name: "Birendranagar", code: "BIR", currencyCode: "NPR", locale: "en-NP", timezone: "Asia/Kathmandu" },
  } }));
  await page.route("**/api/admin/context/stores", (route) => route.fulfill({ json: { items: [{ id: "30000000-0000-4000-8000-000000000001", name: "Birendranagar", code: "BIR" }] } }));
  await page.route("**/api/admin/notifications**", (route) => route.fulfill({ json: { items: [] } }));
  let status = "OPEN";
  let message: Record<string, unknown> | null = null;
  await page.route("**/api/admin/support**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (method !== "GET") expect(route.request().headers()["x-csrf-token"]).toBe("staff-csrf");
    if (url.pathname.endsWith("/messages")) {
      if (method === "POST") {
        message = { id: "70000000-0000-4000-8000-000000000002", sender_type: "STAFF", message: route.request().postDataJSON().message, created_at: createdAt };
        return route.fulfill({ status: 201, json: message });
      }
      return route.fulfill({ json: message ? [message] : [] });
    }
    if (url.pathname.endsWith("/status")) {
      status = route.request().postDataJSON().status;
      return route.fulfill({ json: { id: ticketId, status, updated_at: createdAt } });
    }
    const row = { id: ticketId, ticket_id: "SUP-TEST", subject: "Damaged item", description: "The item arrived damaged and needs review.", category: "RETURN", status, created_at: createdAt, updated_at: createdAt, customer_name: "Customer One" };
    return route.fulfill({ json: url.pathname.endsWith(ticketId) ? row : { items: [row], total: 1 } });
  });

  await page.goto("/admin/commerce/support");
  await expect(page.getByRole("heading", { name: "Support tickets" })).toBeVisible();
  await page.getByRole("link", { name: /SUP-TEST/ }).click();
  await page.getByLabel("Reply to customer").fill("We are reviewing your request.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByRole("status")).toContainText("Reply sent");
  await page.getByLabel("Ticket status").selectOption("CLOSED");
  await page.getByRole("button", { name: "Save status" }).click();
  await expect(page.getByRole("dialog", { name: "Close support ticket" })).toBeVisible();
  await page.getByLabel(/type.*CLOSE TICKET/i).fill("CLOSE TICKET");
  await page.getByRole("button", { name: "Close ticket" }).click();
  await expect(page.getByRole("status")).toContainText("Ticket status updated");
});
