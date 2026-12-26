import { expect, test } from "@playwright/test";

const session = {
  authenticated: true,
  user: {
    id: "10000000-0000-4000-8000-000000000001",
    username: "manager",
    name: "Maya Manager",
    staffNumber: "ST-001",
  },
  role: { key: "store_manager", name: "Store manager", level: 3 },
  mfa: { enabled: false, verified: false },
  capabilities: [
    "dashboard.read",
    "catalog.read",
    "catalog.write",
    "orders.read",
    "orders.fulfil",
    "orders.cancel",
    "customers.read",
    "stores.read",
    "inventory.read",
    "procurement.read",
    "staff.read",
    "audit.read",
  ],
  scope: {
    type: "ORGANIZATION",
    organizationId: "20000000-0000-4000-8000-000000000001",
    storeIds: [],
  },
  storeAssignment: {
    id: "30000000-0000-4000-8000-000000000001",
    name: "Kathmandu",
    code: "KTM",
    currencyCode: "NPR",
    locale: "en-NP",
    timezone: "Asia/Kathmandu",
  },
  organization: {
    id: "20000000-0000-4000-8000-000000000001",
    name: "NOVA MART",
    countryCode: "NP",
    currencyCode: "NPR",
    locale: "en-NP",
    timezone: "Asia/Kathmandu",
  },
};

async function mockAdmin(
  page: import("@playwright/test").Page,
  sessionData = session,
) {
  await page.context().addCookies([
    {
      name: "ops_session",
      value: "browser-test-session",
      url: "http://127.0.0.1:3032",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.route("**/api/operations-auth/session", (route) =>
    route.fulfill({ json: sessionData }),
  );
  await page.route("**/api/admin/context/stores", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: "30000000-0000-4000-8000-000000000001",
            name: "Kathmandu",
            code: "KTM",
          },
          {
            id: "30000000-0000-4000-8000-000000000002",
            name: "Pokhara",
            code: "PKR",
          },
        ],
      },
    }),
  );
  await page.route("**/api/admin/notifications**", (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await page.route("**/api/admin/dashboard**", (route) =>
    route.fulfill({
      json: {
        metrics: {
          revenue: 125000,
          orders: 32,
          average_order_value: 3906.25,
          cancelled_orders: 1,
          low_stock: 4,
          out_of_stock: 1,
          open_purchase_orders: 3,
          overdue_purchase_orders: 1,
          new_customers: 8,
          returning_customers: 14,
          inventory_value: 890000,
          incoming_units: 120,
        },
        revenueTrend: [
          { date: "2026-08-30", revenue: 42000 },
          { date: "2026-08-31", revenue: 83000 },
        ],
        scopeLabel: new URL(route.request().url()).searchParams.get("store_id")
          ? "Selected store"
          : "2 authorized stores",
        currencyCode: "NPR",
      },
    }),
  );
  await page.route("**/api/admin/products**", (route) => {
    if (route.request().method() === "POST")
      return route.fulfill({
        status: 201,
        json: {
          id: "40000000-0000-4000-8000-000000000001",
          sku: "TEA-01",
          name_en: "Nepal Tea",
          status: "DRAFT",
        },
      });
    return route.fulfill({
      json: {
        items: [
          {
            id: "40000000-0000-4000-8000-000000000001",
            sku: "RICE-5KG",
            name_en: "Basmati Rice",
            category_name: "Rice",
            price: 1299,
            currency_code: "NPR",
            price_valid_from: "2026-08-01T00:00:00Z",
            next_price: 1399,
            next_price_valid_from: "2026-12-01T03:15:00Z",
            stock: 18,
            status: "PUBLISHED",
            updated_at: "2026-08-31T00:00:00Z",
          },
        ],
        total: 1,
      },
    });
  });
}

test.describe("admin workspace", () => {
  test("redirects an unauthenticated staff member to sign in without rendering admin content", async ({ page }) => {
    await page.route("**/api/operations-auth/session", (route) =>
      route.fulfill({ status: 401, json: { authenticated: false } }),
    );
    await page.goto("/admin/dashboard");
    await expect(page).toHaveURL(/\/staff-login\?next=%2Fadmin%2Fdashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);
  });

  test("keeps a staff member without dashboard permission out of admin", async ({ page }) => {
    await mockAdmin(page, { ...session, capabilities: [] });
    await page.goto("/admin/dashboard");
    await expect(page.getByRole("heading", { name: "Access Denied" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);
  });

  test("rechecks an expired session when staff return to the admin tab", async ({ page }) => {
    await mockAdmin(page);
    let valid = true;
    await page.route("**/api/operations-auth/session", (route) =>
      route.fulfill(valid
        ? { json: session }
        : { status: 401, json: { authenticated: false } }),
    );
    await page.goto("/admin/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    valid = false;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page).toHaveURL(/\/staff-login\?next=%2Fadmin%2Fdashboard$/, { timeout: 15_000 });
  });

  test("rechecks an expired session on admin navigation", async ({ page }) => {
    await mockAdmin(page);
    let valid = true;
    await page.route("**/api/operations-auth/session", (route) =>
      route.fulfill(valid
        ? { json: session }
        : { status: 401, json: { authenticated: false } }),
    );
    await page.goto("/admin/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    valid = false;
    await page.keyboard.press(process.platform === "darwin" ? "Meta+K" : "Control+K");
    await page.getByPlaceholder(/Search products/).fill("create product");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/staff-login\?next=%2Fadmin%2Fcatalog%2Fproducts$/, { timeout: 15_000 });
  });

  test("keeps an operations staff member without dashboard permission out of the page", async ({ page }) => {
    await mockAdmin(page, { ...session, capabilities: [] });
    await page.goto("/operations/dashboard");
    await expect(page.getByRole("heading", { name: "Access unavailable" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Operations dashboard" })).toHaveCount(0);
  });

  test("rechecks an expired session when staff return to operations", async ({ page }) => {
    await mockAdmin(page);
    let valid = true;
    await page.route("**/api/operations-auth/session", (route) =>
      route.fulfill(valid
        ? { json: session }
        : { status: 401, json: { authenticated: false } }),
    );
    await page.goto("/operations/dashboard");
    await expect(page.getByRole("heading", { name: "Operations dashboard" })).toBeVisible();
    valid = false;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page).toHaveURL(/\/staff-login\?next=%2Foperations%2Fdashboard$/, { timeout: 15_000 });
  });

  test("ignores an unsafe staff sign-in destination", async ({ page }) => {
    await page.route("**/api/operations-auth/login", (route) =>
      route.fulfill({ json: { success: true } }),
    );
    await page.route("**/api/operations-auth/session", (route) =>
      route.fulfill({ json: session }),
    );
    await page.goto("/staff-login?next=%2F%5Cexample.invalid");
    await page.getByLabel("Username").fill("manager");
    await page.getByLabel("Password").fill("test-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/operations\/dashboard$/);
  });

  test("edits a store address and complete weekly hours", async ({ page }) => {
    const storeId = "30000000-0000-4000-8000-000000000001";
    const manager = {
      ...session,
      capabilities: [...session.capabilities, "stores.manage"],
    };
    await mockAdmin(page, manager);
    let submitted: Record<string, unknown> | undefined;
    await page.route(`**/api/admin/stores/${storeId}`, async (route) => {
      const record = {
        id: storeId,
        name_en: "PASALHO Birendranagar",
        address_en: "Birendranagar, Surkhet",
        phone: "9800000011",
        hours_en: null,
        status: "PUBLISHED",
      };
      if (route.request().method() === "PUT") {
        submitted = route.request().postDataJSON() as Record<string, unknown>;
        return route.fulfill({ json: { ...record, ...submitted } });
      }
      return route.fulfill({ json: record });
    });
    await page.goto(`/admin/stores/${storeId}`);
    await page.getByRole("button", { name: "Edit store details" }).click();
    await page.getByRole("textbox", { name: "Exact public address" }).fill("Ward 6, Birendranagar, Surkhet");
    for (const day of ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]) {
      await page.locator(`input[name="hours_${day}"]`).fill(day === "sunday" ? "Closed" : "09:00–18:00");
    }
    await page.getByRole("button", { name: "Save store details" }).click();
    await expect.poll(() => submitted?.address_en).toBe("Ward 6, Birendranagar, Surkhet");
    expect(submitted?.hours_en).toMatchObject({ monday: "09:00–18:00", sunday: "Closed" });
    await expect(page.getByText("Ward 6, Birendranagar, Surkhet")).toBeVisible();
  });

  test("opens scoped audit history from a record and returns focus on close", async ({ page }) => {
    const storeId = "30000000-0000-4000-8000-000000000001";
    await mockAdmin(page);
    await page.route(`**/api/admin/stores/${storeId}`, (route) =>
      route.fulfill({ json: { id: storeId, name_en: "PASALHO Birendranagar", status: "PUBLISHED" } }),
    );
    let requestedEntityId = "";
    await page.route("**/api/admin/audit?**", (route) => {
      requestedEntityId = new URL(route.request().url()).searchParams.get("entity_id") || "";
      return route.fulfill({ json: { items: [{
        id: "70000000-0000-4000-8000-000000000001",
        created_at: "2026-12-03T10:00:00Z",
        event_type: "STORE_UPDATED",
        actor_name: "Maya Manager",
        actor_role: "store_manager",
        changes: { fields: ["address_en"] },
      }], total: 1 } });
    });
    await page.goto(`/admin/stores/${storeId}`);
    await page.getByRole("button", { name: "View audit history" }).click();
    const dialog = page.getByRole("dialog", { name: "Audit history" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("STORE_UPDATED")).toBeVisible();
    await expect(dialog.getByText("Maya Manager", { exact: false })).toBeVisible();
    expect(requestedEntityId).toBe(storeId);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "View audit history" })).toBeFocused();
  });

  test("requires a reason before cancelling an order", async ({ page }) => {
    const orderId = "50000000-0000-4000-8000-000000000001";
    await mockAdmin(page);
    await page.route(`**/api/admin/orders/${orderId}`, (route) =>
      route.fulfill({ json: { id: orderId, order_number: "WEB-001", status: "RECEIVED" } }),
    );
    await page.route(`**/api/admin/orders/${orderId}/items`, (route) =>
      route.fulfill({ json: { items: [] } }),
    );
    let cancellation: Record<string, unknown> | undefined;
    await page.route(`**/api/web-orders/${orderId}/cancel`, (route) => {
      cancellation = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: { id: orderId, order_number: "WEB-001", status: "CANCELLED" } });
    });
    await page.goto(`/admin/commerce/orders/${orderId}`);
    await page.getByRole("button", { name: "Cancel order" }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel order" });
    await expect(dialog.getByRole("button", { name: "Confirm cancellation" })).toBeDisabled();
    await dialog.getByRole("textbox", { name: "Cancellation reason" }).fill("Customer requested cancellation");
    await dialog.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect.poll(() => cancellation?.reason).toBe("Customer requested cancellation");
    await expect(page.getByText("CANCELLED", { exact: true }).first()).toBeVisible();
  });

  test("enforces the checkout lock or requires a typed action outside pre-launch", async ({ page }) => {
    await mockAdmin(page, {
      ...session,
      role: { key: "platform_admin", name: "Platform administrator", level: 9 },
      scope: { ...session.scope, type: "GLOBAL" },
    });
    let change: Record<string, unknown> | undefined;
    await page.route("**/api/admin/checkout-control", (route) => {
      const readiness = [{ key: "catalog", label: "Catalog", ready: true, detail: "Ready" }];
      if (route.request().method() === "PATCH") {
        change = route.request().postDataJSON() as Record<string, unknown>;
        return route.fulfill({ json: { enabled: true, readiness } });
      }
      return route.fulfill({ json: { enabled: false, readiness } });
    });
    await page.goto("/admin/settings");
    if (process.env.NEXT_PUBLIC_PRELAUNCH_LOCK === "true") {
      await expect(page.getByText(/Closed for pre-launch/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Open website checkout" })).toHaveCount(0);
      expect(change).toBeUndefined();
      return;
    }
    await page.getByRole("button", { name: "Open website checkout" }).click();
    const dialog = page.getByRole("dialog", { name: "Open website checkout" });
    await expect(dialog.getByRole("button", { name: "Open checkout" })).toBeDisabled();
    await dialog.getByRole("textbox", { name: "Type OPEN CHECKOUT to confirm" }).fill("OPEN CHECKOUT");
    await dialog.getByRole("button", { name: "Open checkout" }).click();
    await expect.poll(() => change).toMatchObject({ enabled: true, confirmation: "OPEN CHECKOUT" });
    await expect(page.getByRole("button", { name: "Close website checkout" })).toBeVisible();
  });

  test("confirms creator settlement details before recording paid", async ({ page }) => {
    await mockAdmin(page, {
      ...session,
      capabilities: [...session.capabilities, "system.manage"],
      mfa: { enabled: true, verified: true },
    });
    await page.route("**/api/creators", (route) => route.fulfill({ json: { items: [] } }));
    await page.route("**/api/creator-payouts", (route) => route.fulfill({ json: {
      eligible: [{ creator_id: "60000000-0000-4000-8000-000000000001", display_name: "Asha", creator_code: "ASHA01", approved_balance_npr: "120.00", approved_purchase_events: 2 }],
      settlements: [],
    } }));
    let settlement: Record<string, unknown> | undefined;
    await page.route("**/api/creators/60000000-0000-4000-8000-000000000001/payouts", (route) => {
      settlement = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: { payout: { amount_npr: "120.00" } } });
    });
    await page.goto("/admin/marketing/creators");
    await page.getByRole("textbox", { name: "Actual payment reference" }).fill("BANK-123");
    await page.getByRole("button", { name: "Record paid" }).click();
    const dialog = page.getByRole("dialog", { name: "Record creator settlement" });
    await expect(dialog).toContainText("BANK-123");
    await expect(dialog.getByRole("button", { name: "Record paid" })).toBeDisabled();
    await dialog.getByRole("textbox", { name: "Type ASHA01 to confirm" }).fill("ASHA01");
    await dialog.getByRole("button", { name: "Record paid" }).click();
    await expect.poll(() => settlement?.payment_reference).toBe("BANK-123");
  });

  test("renders live dashboard, capability navigation, command palette, and store scope", async ({
    page,
  }) => {
    await mockAdmin(page);
    await page.goto("/admin/dashboard");
    await expect(
      page.getByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    await expect(page.getByText("NPR 125,000.00")).toBeVisible();
    await expect(page.getByRole("link", { name: "Roles" })).toHaveCount(0);

    await page.keyboard.press(
      process.platform === "darwin" ? "Meta+K" : "Control+K",
    );
    await expect(
      page.getByRole("dialog", { name: "Command palette" }),
    ).toBeVisible();
    await page.getByPlaceholder(/Search products/).fill("create product");
    await expect(
      page.getByRole("option", { name: /Create product/ }),
    ).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/admin\/catalog\/products\?create=1/);
    await expect(
      page.getByRole("dialog", { name: /Create product/i }),
    ).toBeVisible();

    await page
      .getByLabel("Store scope")
      .selectOption("30000000-0000-4000-8000-000000000002");
    await expect
      .poll(() =>
        page.evaluate(() =>
          localStorage.getItem("storesync.admin.store-scope"),
        ),
      )
      .toBe("30000000-0000-4000-8000-000000000002");
  });

  test("creates a product once and refreshes the dedicated product table", async ({
    page,
  }) => {
    await mockAdmin(page);
    let creates = 0;
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url().includes("/api/admin/products")
      )
        creates += 1;
    });
    await page.goto("/admin/catalog/products?create=1");
    await page.getByLabel("SKU").fill("TEA-01");
    await page.getByLabel("Product name").fill("Nepal Tea");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByRole("status")).toContainText(
      "created successfully",
    );
    expect(creates).toBe(1);
    await expect(
      page.getByRole("cell", { name: "Basmati Rice" }),
    ).toBeVisible();
  });

  test("submits a scheduled product price with its effective window", async ({
    page,
  }) => {
    await mockAdmin(page);
    let submitted: Record<string, unknown> | undefined;
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url().includes("/api/admin/products")
      ) {
        submitted = request.postDataJSON() as Record<string, unknown>;
      }
    });
    await page.goto("/admin/catalog/products?create=1");
    await page.getByLabel("SKU").fill("SCHEDULED-TEA");
    await page.getByLabel("Product name").fill("Scheduled Tea");
    await page.getByLabel("Selling price (NPR)").fill("120.50");
    await page.getByLabel("Price effective from").fill("2026-12-01T09:00");
    await page.getByLabel("Price effective until").fill("2026-12-31T23:59");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByRole("status")).toContainText(
      "created successfully",
    );
    expect(submitted).toMatchObject({ sku: "SCHEDULED-TEA", price: "120.50" });
    expect(new Date(String(submitted?.valid_from)).toISOString()).toBe(
      submitted?.valid_from,
    );
    expect(new Date(String(submitted?.valid_to)).toISOString()).toBe(
      submitted?.valid_to,
    );
    expect(new Date(String(submitted?.valid_to)).getTime()).toBeGreaterThan(
      new Date(String(submitted?.valid_from)).getTime(),
    );
    await expect(
      page.getByRole("cell", { name: /Next NPR 1,399\.00/ }),
    ).toBeVisible();
  });

  test("retired member pricing page is unavailable to staff", async ({ page }) => {
    await mockAdmin(page, { ...session, capabilities: [...session.capabilities, "pricing.read"] });
    await page.goto("/admin/member-pricing");
    await expect(page.getByText("Unknown administration page")).toBeVisible();
    await expect(page.getByRole("link", { name: "Member pricing" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Preview" })).toHaveCount(0);
  });

  test("adds a creator with a Google email and shows the sign-in link", async ({ page }) => {
    await mockAdmin(page, {
      ...session,
      capabilities: [...session.capabilities, "system.manage"],
      mfa: { enabled: true, verified: true },
    });
    await page.context().addCookies([{
      name: "csrf_token",
      value: "creator-test-csrf",
      url: "http://127.0.0.1:3032",
    }]);
    let creator: Record<string, unknown> | null = null;
    let submitted: Record<string, unknown> | null = null;
    await page.route("**/api/creators", async (route) => {
      if (route.request().method() === "POST") {
        expect(route.request().headers()["x-csrf-token"]).toBe("creator-test-csrf");
        submitted = route.request().postDataJSON() as Record<string, unknown>;
        creator = {
          id: "50000000-0000-4000-8000-000000000001",
          creator_code: "PAS-TEST",
          display_name: submitted.display_name,
          contact_email: submitted.contact_email,
          status: "ACTIVE",
          google_linked: false,
          referral_url: "https://pasalho.example/r/test-creator",
        };
        return route.fulfill({ status: 201, json: { creator } });
      }
      return route.fulfill({ json: { items: creator ? [creator] : [] } });
    });
    await page.route("**/api/creator-analytics?*", (route) => route.fulfill({ json: {
      period: { from: "2026-11-01", to: "2026-11-30" },
      metrics: {}, channels: [], daily: [], leaderboard: [],
      profitability: { available: false, purchases_missing_cogs: 0, scope: "" },
    } }));
    await page.route("**/api/creator-payouts", (route) => route.fulfill({ json: { eligible: [], settlements: [] } }));

    await page.goto("/admin/marketing/creators");
    await expect(page.getByRole("heading", { name: "Creator Programme" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Invite a creator" })).toBeVisible();
    await page.getByRole("textbox", { name: "Creator name" }).fill("Maya Creator");
    await page.getByRole("textbox", { name: "Google account email" }).fill("maya@example.com");
    await page.getByRole("button", { name: "Add creator" }).click();
    await expect(page.getByRole("status")).toContainText("Creator added");
    expect(submitted).toMatchObject({ display_name: "Maya Creator", contact_email: "maya@example.com" });
    await expect(page.getByRole("link", { name: "creator sign-in page" })).toHaveAttribute("href", "/creator");
    await expect(page.getByRole("textbox", { name: "Verified Google email" })).toHaveValue("maya@example.com");
  });

  test("guides an unverified admin through authenticator setup", async ({ page }) => {
    await mockAdmin(page, {
      ...session,
      capabilities: [...session.capabilities, "system.manage", "settings.manage"],
    });
    await page.context().addCookies([{
      name: "csrf_token",
      value: "mfa-test-csrf",
      url: "http://127.0.0.1:3032",
    }]);
    await page.route("**/api/operations-auth/mfa/setup", (route) => {
      expect(route.request().headers()["x-csrf-token"]).toBe("mfa-test-csrf");
      return route.fulfill({ json: { secret: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567" } });
    });
    let submitted: Record<string, unknown> | null = null;
    await page.route("**/api/operations-auth/mfa/confirm", (route) => {
      submitted = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: { enabled: true, signInAgain: true } });
    });
    await page.route("**/api/operations-auth/logout", (route) => route.fulfill({ json: { success: true } }));

    await page.goto("/admin/marketing/creators");
    await expect(page.getByRole("link", { name: "Set up authenticator in Settings" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add creator" })).toHaveCount(0);
    await page.getByRole("link", { name: "Set up authenticator in Settings" }).click();
    await page.getByRole("button", { name: "Set up authenticator" }).click();
    await expect(page.getByText("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")).toBeVisible();
    await page.getByRole("textbox", { name: "Six-digit code from the app" }).fill("123456");
    await page.getByLabel("Your staff password").fill("secure-password");
    await page.getByRole("button", { name: "Verify and finish setup" }).click();
    await expect(page).toHaveURL(/\/staff-login\?next=/, { timeout: 20_000 });
    expect(submitted).toMatchObject({
      secret: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
      code: "123456",
      password: "secure-password",
    });
  });
});

test("reviews website packs, store prices, suggestions, delivery and WhatsApp item lines", async ({ page }) => {
  await mockAdmin(page);
  const item = { id: "dal-5", sku: "DAL-5", name: "Masoor Dal", pack_size: "500 g", unit: "pack", price: 180, availability_status: "AVAILABLE" };
  await page.route("**/api/public/products?limit=2500", r => r.fulfill({ json: [item, { ...item, id: "dal-1", sku: "DAL-1", pack_size: "1 kg", price: 340 }] }));
  await page.route("**/api/public/delivery-areas?store_id=" + session.storeAssignment.id, r => r.fulfill({ json: [{ ward_id: 1, ward_number: 5, municipality: "Birendranagar", delivery_fee: 50, minimum_order_value: 100, free_delivery_threshold: 500 }] }));
  await page.route("**/api/admin/products?**", r => r.fulfill({ json: {items: [{ ...item, stock: 8, price: 190, status: "PUBLISHED" }]}}));
  await page.goto("/admin/dashboard");
  const open = page.getByRole("button", {name:"Review website catalogue"});
  await open.click();
  const input = page.getByLabel("Find a product or check a suggestion");
  await input.fill("मसुरो 500 g");
  await expect(page.getByRole("link", {name:"Review product"})).toHaveAttribute("href", "/admin/catalog/products/dal-5");
  await expect(page.getByRole("link", {name:/Masoor Dal/})).toHaveAttribute("href", "/product/masoor-dal--dal-5");
  await input.fill("unlisted grocery");
  await expect(page.getByText(/No published match/)).toBeVisible();
  await page.getByText("Check a WhatsApp request", {exact:true}).click();
  const lines = page.getByLabel("WhatsApp item lines");
  await lines.fill("2 x Masoor Dal (500 g pack) - Rs. 350 [SKU:DAL-5]");
  await expect(page.getByText(/Price changed/)).toBeVisible();
  await expect(page.getByText(/Current subtotal NPR\s+360/)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(lines).toHaveValue(/DAL-5/);
  await lines.fill("2 x Unknown - Rs. 350 [SKU:?]");
  await expect(page.getByText(/ambiguous SKU/)).toBeVisible();
  await expect(page.getByText(/Current subtotal/)).toHaveCount(0);
  await page.getByLabel("Store scope").selectOption(session.storeAssignment.id);
  await open.click();
  await page.getByText("Delivery estimates by ward").click();
  await expect(page.getByText(/Free from NPR\s+500/)).toBeVisible();
  await page.getByLabel("Find a product or check a suggestion").fill("DAL-5");
  await page.getByRole("button",{name:"Compare stock and price"}).first().click();
  await expect(page.getByText(/Store stock 8 .* differs from website/)).toBeVisible();
});

test("limits catalogue review and insights to authorized staff", async ({ page }) => {
  await mockAdmin(page, { ...session, capabilities: ["dashboard.read"] });
  await page.goto("/admin/dashboard");
  await expect(page.getByRole("heading", {name:"Dashboard"})).toBeVisible();
  await expect(page.getByText("Review website catalogue")).toHaveCount(0);
  await expect(page.getByText("Buyer feedback")).toHaveCount(0);
});

test("shows buyer feedback and profit for a global administrator", async ({ page }) => {
  await mockAdmin(page, { ...session, scope: {...session.scope, type:"GLOBAL"}, capabilities: ["system.manage"] });
  await page.route("**/api/admin/storefront-insights**", r => r.fulfill({json:{months:[],feedback:[{submitted_at:"2026-01-02",motivation:"Clear packs",hesitation:"Delivery"}],more:false}}));
  await page.goto("/admin/dashboard");
  await expect(page.getByText("Profit per visitor", {exact:true})).toBeVisible();
  await expect(page.getByText(/Clear packs/)).toBeVisible();
});

test("sends Nepali name and pack fields with a new product draft", async ({ page }) => {
  await mockAdmin(page);
  await page.goto("/admin/catalog/products?create=1");
  await page.getByLabel("SKU").fill("DAL-5");
  await page.getByLabel("Product name").fill("Masoor Dal");
  await page.getByLabel("Nepali name").fill("मसुरो");
  await page.getByLabel("Pack size").fill("500 g");
  await page.getByLabel("Selling unit").fill("pack");
  const sent = page.waitForRequest(r => r.method() === "POST" && r.url().endsWith("/api/admin/products"));
  await page.getByRole("button", { name: "Create", exact: true }).click();
  expect((await sent).postDataJSON()).toMatchObject({ name_ne:"मसुरो", pack_size_en:"500 g", unit_en:"pack" });
});

const adminScreens = {
  "commerce/support": "Support tickets",
  "content/pages": "Content pages",
  "content/offers": "Promotions",
  "catalog/products": "Products",
  "catalog/categories": "Categories",
  "commerce/orders": "Orders",
  "customers": "Customers",
  "stores": "Stores",
  "inventory": "Inventory",
  "inventory/batches": "Inventory batches",
  "inventory/adjustments": "Inventory adjustments",
  "procurement/suppliers": "Suppliers",
  "procurement/purchase-orders": "Purchase orders",
  "procurement/receiving": "Receiving",
  "organization/staff": "Staff",
  "organization/roles": "Roles and permissions",
  "audit": "Audit log",
  "dashboard": "Dashboard",
  "content/campaigns": "Campaigns",
  "marketing/creators": "Creator Programme",
  "settings": "Settings"
};

for (const [path, heading] of Object.entries(adminScreens)) {
  test("staff screen renders " + path, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/api/admin/**", r => r.fulfill({json:{items:[], total:0, months:[], feedback:[]}}));
    await page.route("**/api/creators**", r => r.fulfill({json:{items:[]}}));
    await page.route("**/api/creator-payouts**", r => r.fulfill({json:{eligible:[], settlements:[]}}));
    await mockAdmin(page, { ...session, role: { ...session.role, key: "platform_admin" }, scope:{...session.scope, type:"GLOBAL"} });
    await page.goto("/admin/" + path);
    await expect(page.getByRole("heading", {level:1, name: heading, exact:true})).toBeVisible();
    await expect(page.getByText(/The catalogue is taking longer/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("WhatsApp requests and suggestions are separate and clear on access loss", async ({page}) => {
  await mockAdmin(page, {...session, scope:{...session.scope,type:"GLOBAL"}, capabilities:["system.manage"]});
  let denied = false;
  await page.route("**/api/admin/storefront-insights**", r => r.fulfill({json:{months:[],feedback:[],more:false}}));
  await page.route("**/api/admin/whatsapp-inbox", r => denied ? r.fulfill({status:403,json:{}}) : r.fulfill({json:{items:[
    {kind:"order",reference:"WA-261226-0123456789ABCDEF",summary:"2 x Rice [SKU:RICE]",received_at:"2026-12-26T03:00:00Z"},
    {kind:"suggestion",reference:null,summary:"मसुरो ५०० ग्राम",received_at:"2026-12-26T03:01:00Z"},
  ]}}));
  await page.goto("/admin/dashboard");
  await expect(page.getByText(/WA-261226/)).toBeVisible();
  await page.getByLabel("WhatsApp message type").selectOption("suggestion");
  await expect(page.getByText("मसुरो ५०० ग्राम")).toBeVisible();
  await expect(page.getByText(/WA-261226/)).toHaveCount(0);
  denied = true;
  await page.getByRole("button",{name:"Refresh inbox"}).click();
  await expect(page.getByText(/Inbox unavailable/)).toBeVisible();
  await expect(page.getByText("मसुरो ५०० ग्राम")).toHaveCount(0);
  denied = false;
  await page.getByRole("button",{name:"Refresh inbox"}).click();
  await expect(page.getByText("मसुरो ५०० ग्राम")).toBeVisible();
});

test("store staff cannot load the global WhatsApp inbox",async ({page})=>{
  await mockAdmin(page);
  let requests = 0;
  await page.route("**/api/admin/whatsapp-inbox", r => { requests++; return r.fulfill({json:{items:[]}}); });
  await page.goto("/admin/dashboard");
  await expect(page.getByText("Review website catalogue")).toBeVisible();
  await expect(page.getByRole("heading",{name:"WhatsApp inbox"})).toHaveCount(0);
  expect(requests).toBe(0);
});
