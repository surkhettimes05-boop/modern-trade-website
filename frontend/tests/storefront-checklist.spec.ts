import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';

// Run with API_URL=http://127.0.0.1:4067 on the local Next server and
// STOREFRONT_FIXTURES=1 on Playwright. Use one worker for the fixture port.
test.skip(process.env.STOREFRONT_FIXTURES !== '1', 'Requires isolated storefront fixtures');
const storeId = '3b38f45c-a40a-47db-8021-d69b8cdcce00';
const orderId = 'cd5603b5-e275-4597-a466-502a07f151ba';
const catalog = ['Masoor Dal', 'Chana Dal', 'Sugar', 'Soybean', 'Moong Dal'].map((name, i) => ({
  id: String(i), name, sku: ['PUL-018', 'PUL-019', 'SUGAR001', 'PUL-015', 'PUL-020'][i],
  category_name: i === 2 ? 'Salt, sugar & spices' : 'Dal & pulses', brand: 'Pasalho',
  price: 125, original_price: 150, unit: 'pack', pack_size: '1 kg',
  availability_status: i === 4 ? 'OUT_OF_STOCK' : 'AVAILABLE',
}));
const server = createServer((req, res) => {
  const path = req.url?.split('?')[0];
  const data: Record<string, unknown> = {
    '/api/public/stores': [{ id: storeId, name: 'Birendranagar' }],
    '/api/public/categories': [{ id: 'pulses', name: 'Dal & pulses' }],
    '/api/public/products': catalog,
    '/api/public/checkout-status': { enabled: true },
    '/api/public/delivery-areas': [{
      municipality_id: 1, municipality: 'Birendranagar', ward_id: 5, ward_number: 5,
      delivery_fee: 50, estimated_delivery_hours: 3, minimum_order_value: 100,
      free_delivery_threshold: 500,
    }],
    ['/api/customer/orders/' + orderId]: {
      id: orderId, order_number: 'TEST-001', status: 'DELIVERED', payment_status: 'PAID',
      total_amount: 125, items: [{ product_id: '0' }],
    },
  };
  res.writeHead(path === '/api/auth/session/validate' ? 401 : 200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data[path || ''] || []));
});

test.beforeAll(async ({ request }) => {
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(4067, '127.0.0.1', resolve));
  // Let a cold Next dev server compile the route before the UI's delivery timer starts.
  const areas = await request.get('/api/public/delivery-areas?store_id=' + storeId);
  expect(areas.ok()).toBe(true);
});
test.afterAll(async () => {
  server.closeAllConnections();
  server.close();
});
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pasalho-location-dismissed', '1'));
});

test('packs, location, delivery threshold and complementary add-ons', async ({ page }) => {
  await page.goto('/product/masoor-dal');
  const buy = page.locator('.buy-box');
  await expect(buy.locator('.buy-benefits li')).toHaveCount(4);
  await expect(buy.locator('.purchase-trust > *')).toHaveCount(3);
  await buy.getByRole('button', { name: /Pack of 3/ }).click();
  await expect(buy.locator('.quantity span')).toHaveText('3');
  await expect(buy.getByRole('button', { name: /Pack of 3/ })).toContainText('75');
  await buy.getByLabel('Delivery area and ward').selectOption('5');
  await expect(buy).toContainText('Estimated by');
  await expect(buy).toContainText(/50 delivery/);
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', await page.evaluate(() => window.innerWidth));
  await buy.getByRole('button', { name: 'Add to cart' }).click();
  const drawer = page.getByRole('dialog', { name: /Cart/ });
  await expect(drawer.getByRole('progressbar')).toHaveJSProperty('value', 375);
  await expect(drawer.locator('.basket-extra')).toHaveCount(3);
  await drawer.getByRole('button', { name: 'Add Sugar' }).click();
  await expect(drawer).toContainText('Free delivery threshold reached');
  await drawer.getByRole('link', { name: 'Review cart & checkout' }).click();
  await expect(page.locator('.cart-page').getByRole('progressbar')).toHaveJSProperty('value', 500);
  await page.locator('.cart-line').first().getByLabel('Decrease quantity').click();
  await expect(page.locator('.cart-page .delivery-check')).toContainText('125 more for free delivery');
  await page.route('**/api/auth/session/validate', route => route.fulfill({ json: { authenticated: true, customer: { id: 'test-customer' } } }));
  // Preserve the merged basket when the client subsequently refreshes the signed-in cart.
  let saved: { product_id: string; quantity: number }[] = [];
  await page.route('**/api/shopping-cart/merge-browser', route => {
    saved = route.request().postDataJSON().items;
    return route.fulfill({json:{cart_id:'fixture-cart',items:saved}});
  });
  await page.route('**/api/shopping-cart', route => route.fulfill({json:{id:'fixture-cart'}}));
  await page.route('**/api/shopping-cart/fixture-cart/items', route => {
    if (route.request().method() === 'PUT') saved = route.request().postDataJSON().items;
    return route.fulfill({json:saved});
  });
  await page.route('**/api/customer-pricing/web/quotes', route => route.fulfill({ json: { quote: {
    quoteId: 'fixture', finalTotal: '375', subtotal: '375', discountTotal: '0', items: [],
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  } } }));
  await page.route('**/api/checkout/service-areas*', route => route.fulfill({ json: [
    { id: 1, name_en: 'Birendranagar', wards: [{ id: 5, ward_number: 5 }] },
  ] }));
  await page.route('**/api/checkout/delivery-quote', route => route.fulfill({ json: {
    serviceable: true, delivery_fee: 50, estimated_delivery_hours: 3,
  } }));
  await page.goto('/checkout');
  await expect(page.getByRole('combobox', { name: 'Ward', exact: true })).toHaveValue('5');
  await expect(page.getByText(/Estimated by/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Place COD order' })).toBeEnabled();
});

test('paid orders offer one separate addition and accept feedback', async ({ page }) => {
  let body;
  await page.route('**/api/customer/orders/*/feedback', route => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: { submitted: true } });
  });
  await page.goto('/account/orders/' + orderId);
  await expect(page.locator('.basket-extra')).toHaveCount(1);
  await page.getByLabel('What made you buy today?').fill('Delivery');
  await page.getByRole('button', { name: 'Send feedback' }).click();
  await expect(page.getByText('Thank you for your feedback.')).toBeVisible();
  expect(body).toEqual({ motivation: 'Delivery', hesitation: '' });
  await page.locator('.basket-extra button').click();
  await expect(page.locator('.drawer-item')).toHaveCount(1);
  await expect(page.locator('.drawer-item')).not.toContainText('Masoor Dal');
});

test('global dashboard records monthly profit including losses', async ({ page }) => {
  await page.route('**/api/operations-auth/session', route => route.fulfill({ json: {
    authenticated: true, user: { id: 'id', name: 'Admin' }, role: { key: 'platform_admin' },
    scope: { type: 'GLOBAL', storeIds: [] }, capabilities: ['system.manage', 'dashboard.read'],
  } }));
  await page.route('**/api/admin/**', route => {
    const req = route.request();
    if (req.url().includes('/storefront-insights')) return route.fulfill({ json: req.method() === 'PUT'
      ? req.postDataJSON()
      : { months: [], feedback: [{ submitted_at: '2026-01-01', motivation: 'Fast delivery' }], more: false } });
    return route.fulfill({ json: { items: [], metrics: {} } });
  });
  await page.goto('/admin');
  await expect(page.getByText('Fast delivery')).toBeVisible();
  await page.getByLabel('Profit (NPR)').fill('-100');
  await page.getByLabel('Unique visitors').fill('0');
  await expect(page.getByRole('button', { name: 'Save month' })).toBeDisabled();
  await page.getByLabel('Unique visitors').fill('40');
  await expect(page.locator('output')).toContainText(/-.*2.50 per visitor/);
  await page.getByRole('button', { name: 'Save month' }).click();
  await expect(page.getByText('Month saved.')).toBeVisible();
});
