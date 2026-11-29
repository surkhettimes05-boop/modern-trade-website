import { expect, test, type APIRequestContext } from '@playwright/test';

async function hasServerCatalog(request: APIRequestContext) {
  try {
    const response = await request.get('/api/public/products?limit=2500');
    const rows = response.ok() ? await response.json() : null;
    return Array.isArray(rows) && rows.length > 0;
  } catch { return false; }
}

if (process.env.PASALHO_CHROMIUM_PATH) {
  test.use({ launchOptions: { executablePath: process.env.PASALHO_CHROMIUM_PATH } });
}

// Preview-only regression: exercise the customer-facing catalogue with a known
// incomplete import, without touching the actual Neon or Render resources.
test.describe('public catalogue preview', () => {
  test.skip(process.env.PASALHO_BROWSE_ONLY !== 'true', 'Requires PASALHO_BROWSE_ONLY=true on the web server');

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('pasalho-location-dismissed', '1');
    });
    await page.route('**/api/public/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      const response = path.endsWith('/products') ? [{
        id: 'preview-soybean', name: 'Soybean', sku: 'PUL-015', category_name: 'Pulses',
        description: 'Test catalog / stock import', price: 60, original_price: 80, pack_size: '1 kg', unit: 'pack',
        availability_status: 'AVAILABLE',
      }] : path.endsWith('/categories') ? [{ id: 'pulses', name: 'Pulses', slug: 'pulses' }]
        : path.endsWith('/stores') ? [{ id: 'store-1', name: 'PASALHO Birendranagar' }]
          : path.endsWith('/campaigns') ? [{ id: 'test-hero', title_en: 'preety swestka offer', placements: ['HOME_HERO'] }]
            : [];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) });
    });
  });

  test('hides unverified campaign, discounts and availability claims', async ({ page, isMobile, request }) => {
    test.skip(await hasServerCatalog(request), 'Fixture-specific test requires an empty server catalogue');
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Fresh groceries, closer to home.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'preety swestka offer' })).toHaveCount(0);
    await expect(page.getByText('LIVE OFFERS')).toHaveCount(0);
    await expect(page.getByText('Cash on delivery · Store pickup')).toHaveCount(0);
    await expect(page.getByText('Catalogue preview · WhatsApp requests only')).toBeVisible();

    await page.goto('/shop');
    const productCards = page.locator('.product-card');
    await expect(productCards.first()).toBeVisible();
    const stockLabels = page.locator('.product-card .stock');
    await expect(stockLabels.first()).toHaveText('Indicative price · Stock not yet confirmed');
    for (const stockLabel of await stockLabels.all()) {
      await expect(stockLabel).toHaveText('Indicative price · Stock not yet confirmed');
    }
    await expect(page.locator('.product-card .deal-badge')).toHaveCount(0);
    await expect(page.locator('.product-card .price-row del')).toHaveCount(0);

    if (isMobile) await page.getByRole('button', { name: 'Filters', exact: true }).click();
    await page.getByPlaceholder('Name, SKU or category').fill('Soybean');
    await expect(page.locator('.product-card')).toHaveCount(1);
    await page.getByPlaceholder('Name, SKU or category').fill('No matching product');
    await expect(page.getByText('No products match these filters.')).toBeVisible();
    await page.goto('/category/pulses');
    await expect(page.getByRole('heading', { name: 'Pulses', exact: true })).toBeVisible();
    await expect(page.locator('.product-card').first()).toBeVisible();
    await page.goto('/shop');

    const productHref = await productCards.first().locator('a').first().getAttribute('href');
    expect(productHref).toMatch(/^\/product\//);
    await productCards.first().getByRole('button', { name: 'Add to WhatsApp request' }).click();
    await expect(page.getByRole('dialog', { name: /Cart/ })).toBeVisible();
    await page.getByRole('link', { name: 'Prepare WhatsApp request' }).click();
    await expect(page).toHaveURL(/\/whatsapp-order$/);
    await expect(page.getByRole('heading', { name: 'Order through WhatsApp' })).toBeVisible();

    await page.goto('/checkout');
    await expect(page).toHaveURL(/\/launch-info/);
    await expect(page.getByText('29 practical departments')).toHaveCount(0);
  });

  test('keeps unpublished offers off the preview page', async ({ page }) => {
    await page.goto('/offers');
    await expect(page.getByRole('heading', { name: 'Offers are opening later' })).toBeVisible();
    await expect(page.getByText('preety swestka offer')).toHaveCount(0);
    await expect(page.locator('main').getByRole('link', { name: 'Browse published products' })).toBeVisible();
  });

  test('shows the official Founding 1,000 registration path without login', async ({ page, isMobile }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Explore Founding 1,000' })).toBeVisible();
    if (isMobile) await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Founding 1,000' }).first()).toBeVisible();
    await page.goto('/founders');
    await expect(page.getByRole('heading', { name: 'Join Founding 1,000' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Join Founding 1000' })).toHaveAttribute('href', 'https://tally.so/r/larWB6');
    await expect(page.getByText(/application, not confirmation of membership/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send OTP' })).toHaveCount(0);
  });

  test('prepares a guest WhatsApp request and keeps the cart across reloads', async ({ page, request }) => {
    test.skip(await hasServerCatalog(request), 'Fixture-specific test requires an empty server catalogue');
    await page.goto('/whatsapp-order');
    await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
    await page.goto('/shop');
    await page.locator('.product-card').first().getByRole('button', { name: 'Add to WhatsApp request' }).click();
    await page.goto('/whatsapp-order');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Order through WhatsApp' })).toBeVisible();
    await page.getByLabel('Full name').fill('QA Pasalho Customer');
    await page.getByLabel('Delivery phone').fill('9412345678');
    await page.getByLabel('Complete address').fill('Ward 6, Birendranagar, Surkhet');
    await page.getByRole('button', { name: 'Review WhatsApp message' }).click();
    await expect(page.locator('main [role="alert"]')).toContainText('valid Nepali mobile number');
    await page.getByLabel('Delivery phone').fill('9912345678');
    await page.getByRole('button', { name: 'Review WhatsApp message' }).click();
    await expect(page.getByRole('heading', { name: 'Ready to open WhatsApp' })).toBeVisible();
    const href = await page.getByRole('link', { name: /Open WhatsApp/ }).getAttribute('href');
    expect(href).toMatch(/^https:\/\/wa\.me\/9779822403262\?text=/);
    const message = new URL(href!).searchParams.get('text') || '';
    expect(message).toMatch(/WA-\d{6}-[A-F0-9]{16}/);
    expect(message).toContain('QA Pasalho Customer');
    expect(message).toContain('9912345678');
    expect(message).toContain('Soybean');
    expect(message).toContain('Soybean (1 kg pack)');
    expect(message).toContain('Ward 6, Birendranagar, Surkhet');
    expect(message).toContain('Please confirm stock, final price, delivery charge');
    await expect(page.getByText(/must press Send/i)).toBeVisible();
  });

  test('does not add an unavailable product to a WhatsApp request', async ({ page, request }) => {
    test.skip(await hasServerCatalog(request), 'Fixture-specific test requires an empty server catalogue');
    await page.route('**/api/public/products**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{
        id: 'preview-soybean', name: 'Soybean', sku: 'PUL-015', category_name: 'Pulses',
        price: 60, availability_status: 'OUT_OF_STOCK',
      }]) });
    });
    await page.goto('/shop');
    await expect(page.locator('.product-card').first().getByRole('button', { name: 'Currently unavailable' })).toBeDisabled();
    await page.goto('/whatsapp-order');
    await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
  });
});
