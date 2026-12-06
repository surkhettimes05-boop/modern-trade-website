import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const pages = [
  "/",
  "/shop",
  "/account",
  "/loyalty",
  "/staff-login",
  "/cart",
  "/checkout",
  "/whatsapp-order",
  "/account/orders",
  "/account/addresses",
  "/account/orders/00000000-0000-4000-8000-000000000001",
];

async function scanPage(page: Page, route: string) {
  const response = await page.goto(route, { waitUntil: "domcontentloaded" });
  expect(response?.status(), `${route} must be a real page`).toBe(200);
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((violation) =>
    ["serious", "critical"].includes(violation.impact || ""),
  );
  console.log(`${route}: ${serious.map((violation) => `${violation.id}(${violation.nodes.length})`).join(", ") || "none"}`);
  await test.info().attach("axe-results", {
    body: JSON.stringify(results, null, 2),
    contentType: "application/json",
  });
  expect(serious, `${route} accessibility violations`).toEqual([]);
}

test.describe("accessibility release scan", () => {
  for (const route of pages) {
    test(`${route} has no serious or critical axe violations`, async ({ page }) => {
      await scanPage(page, route);
    });
  }

  test("a published product has no serious or critical axe violations", async ({ page, request }) => {
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const paths = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((match) => new URL(match[1]).pathname)
      .filter((path) => path.startsWith("/product/"));
    expect(paths.length, "the release catalogue needs a published product").toBeGreaterThan(0);
    await scanPage(page, paths[0]);
  });
});
