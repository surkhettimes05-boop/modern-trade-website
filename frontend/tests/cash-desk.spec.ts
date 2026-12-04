import { expect, test } from '@playwright/test';

const storeId = '30000000-0000-4000-8000-000000000001';
const saleId = '40000000-0000-4000-8000-000000000001';
const productId = '50000000-0000-4000-8000-000000000001';
const origin = new URL(process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3032').origin;

test('cashier counts cash and receives a receipt with change', async ({ page }) => {
  await page.context().addCookies([
    { name: 'ops_session', value: 'test-session', url: origin, httpOnly: true, sameSite: 'Lax' },
    { name: 'csrf_token', value: 'pos-csrf', url: origin },
  ]);
  await page.route('**/api/operations-auth/session', (route) => route.fulfill({ json: {
    authenticated: true,
    user: { id: '10000000-0000-4000-8000-000000000001', name: 'Cashier', username: 'cashier' },
    role: { key: 'cashier', name: 'Cashier', level: 2 },
    capabilities: ['pos.execute'],
    scope: { type: 'STORE', storeIds: [storeId] },
    storeAssignment: { id: storeId, name: 'Birendranagar', code: 'BIR', currencyCode: 'NPR', locale: 'en-NP', timezone: 'Asia/Kathmandu' },
  } }));
  const searches: string[] = [];
  await page.route('**/api/pos/catalog?*', (route) => {
    searches.push(new URL(route.request().url()).searchParams.get('search') || '');
    return route.fulfill({ json: [
      { id: productId, sku: 'RICE', name: 'Rice', unit_price: '125.50', available_quantity: 5 },
    ] });
  });
  await page.route('**/api/shifts/open?*', (route) => route.fulfill({ json: { id: 'shift', shift_number: 'SHIFT-1', opening_cash: '100.00', status: 'OPEN' } }));
  let completed = false;
  await page.route('**/api/pos/sale', (route) => {
    expect(route.request().headers()['x-csrf-token']).toBe('pos-csrf');
    expect(route.request().postDataJSON()).toMatchObject({ store_id: storeId, payment_method: 'CASH', items: [{ product_id: productId, quantity: 2 }] });
    return route.fulfill({ json: { sale_id: saleId, sale_status: 'DRAFT' } });
  });
  await page.route(`**/api/pos/sale/${saleId}/status`, (route) => {
    expect(route.request().headers()['x-csrf-token']).toBe('pos-csrf');
    expect(route.request().postDataJSON()).toEqual({ status: 'COMPLETED', cash_received: 300 });
    completed = true;
    return route.fulfill({ json: { sale_status: 'COMPLETED' } });
  });
  const saleDetail = () => ({
    id: saleId, sale_number: 'POS-TEST', sale_status: completed ? 'COMPLETED' : 'DRAFT', total_amount: '251.00',
    items: [{ product_id: productId, product_name: 'Rice', quantity: '2', line_total: '251.00' }],
    tenders: completed ? [{ amount: '251.00', cash_received: '300.00', change_amount: '49.00' }] : [],
  });
  await page.route(`**/api/pos/sale/${saleId}`, (route) => route.fulfill({ json: saleDetail() }));
  await page.route('**/api/pos/sale/number/*', (route) => route.fulfill({ json: saleDetail() }));

  await page.goto('/operations/pos');
  await expect(page.getByRole('heading', { name: 'Cash desk' })).toBeVisible();
  await page.getByLabel('Find product').fill('Rice');
  await expect.poll(() => searches).toContain('Rice');
  await page.getByRole('button', { name: 'Add one Rice' }).click({ clickCount: 2 });
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(page.getByRole('heading', { name: 'Draft sale' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Draft sale' })).toBeVisible();
  await page.getByLabel('Counted cash received').fill('200');
  await page.getByRole('button', { name: 'Complete cash sale' }).click();
  await expect(page.getByText('Enter the counted cash amount')).toBeVisible();
  await page.getByLabel('Counted cash received').fill('300');
  await page.getByRole('button', { name: 'Complete cash sale' }).click();
  await expect(page.getByRole('heading', { name: 'Cash receipt' })).toBeVisible();
  await expect(page.getByText('Change: NPR 49.00')).toBeVisible();
});

test('shift manager records opening and closing cash variance', async ({ page }) => {
  const shiftId = '60000000-0000-4000-8000-000000000001';
  let open = false;
  await page.context().addCookies([
    { name: 'ops_session', value: 'test-session', url: origin, httpOnly: true, sameSite: 'Lax' },
    { name: 'csrf_token', value: 'shift-csrf', url: origin },
  ]);
  await page.route('**/api/operations-auth/session', (route) => route.fulfill({ json: {
    authenticated: true,
    user: { id: '10000000-0000-4000-8000-000000000001', name: 'Shift Manager', username: 'manager' },
    role: { key: 'store_manager', name: 'Store manager', level: 3 },
    capabilities: ['shifts.manage'],
    scope: { type: 'STORE', storeIds: [storeId] },
    storeAssignment: { id: storeId, name: 'Birendranagar', code: 'BIR', currencyCode: 'NPR', locale: 'en-NP', timezone: 'Asia/Kathmandu' },
  } }));
  await page.route('**/api/shifts/open?*', (route) => open
    ? route.fulfill({ json: { id: shiftId, shift_number: 'SHIFT-1', opening_cash: '100.00', status: 'OPEN' } })
    : route.fulfill({ status: 404, json: { error: 'No open shift found' } }));
  await page.route('**/api/shifts', (route) => {
    expect(route.request().headers()['x-csrf-token']).toBe('shift-csrf');
    expect(route.request().postDataJSON()).toMatchObject({ store_id: storeId, opening_cash: 100 });
    open = true;
    return route.fulfill({ json: { id: shiftId, shift_number: 'SHIFT-1', opening_cash: '100.00', status: 'OPEN' } });
  });
  await page.route(`**/api/shifts/${shiftId}/close`, (route) => {
    expect(route.request().headers()['x-csrf-token']).toBe('shift-csrf');
    expect(route.request().postDataJSON()).toEqual({ closing_cash: 400 });
    open = false;
    return route.fulfill({ json: { id: shiftId, shift_number: 'SHIFT-1', expected_cash: '351.00', cash_variance: '49.00', status: 'CLOSED' } });
  });

  await page.goto('/operations/shifts');
  await expect(page.getByRole('heading', { name: 'Cash shifts' })).toBeVisible();
  await page.getByLabel('Counted opening cash').fill('100.00');
  await page.getByRole('button', { name: 'Open shift' }).click();
  await expect(page.getByRole('heading', { name: 'SHIFT-1' })).toBeVisible();
  await page.getByLabel('Counted closing cash').fill('400.00');
  await page.getByRole('button', { name: 'Close shift and show variance' }).click();
  await expect(page.getByText(/Expected NPR 351.00; variance NPR 49.00/)).toBeVisible();
});
