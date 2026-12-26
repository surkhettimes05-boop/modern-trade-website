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

  test('merges a saved guest cart once after a customer session is available', async ({ page, request }) => {
    test.skip(await hasServerCatalog(request), 'Fixture-specific test requires an empty server catalogue');
    let mergeCount = 0;
    let signedIn = false;
    let serverQuantity = 3;
    await page.addInitScript(() => {
      if (localStorage.getItem('pasalho-cart-owner')) return;
      localStorage.setItem('pasalho-cart-v1', JSON.stringify([{ product: {
        id: 'preview-soybean', sku: 'PUL-015', name: 'Soybean', slug: 'soybean', brand: 'Test', category: 'Pulses',
        image: '/placeholder-product.svg', description: '', price: 60, rating: 0, reviews: 0,
        availability: 'AVAILABLE', tags: [], specifications: {},
      }, qty: 1 }]));
      localStorage.setItem('pasalho-cart-source', 'e310ba54-a302-4a42-a2cf-673b1d006c16');
      localStorage.setItem('pasalho-store', 'store-1');
    });
    await page.route('**/api/public/checkout-status', (route) => route.fulfill({ json: { enabled: true } }));
    await page.route('**/api/auth/session/validate', (route) => route.fulfill(signedIn
      ? { json: { valid: true, customer: { id: 'customer-1' } } }
      : { status: 401, json: { error: 'Customer login required' } }));
    await page.route('**/api/shopping-cart/merge-browser', async (route) => {
      mergeCount += 1;
      const payload = route.request().postDataJSON();
      expect(payload.source_id).toBe('e310ba54-a302-4a42-a2cf-673b1d006c16');
      expect(payload.items).toEqual([{ product_id: 'preview-soybean', quantity: 1 }]);
      await route.fulfill({ json: { cart_id: 'cart-1', merged: true, items: [{ product_id: 'preview-soybean', quantity: 3 }] } });
    });
    await page.route('**/api/shopping-cart', (route) => route.fulfill({ json: { id: 'cart-1' } }));
    await page.route('**/api/shopping-cart/cart-1/items', (route) => {
      if (route.request().method() === 'PUT') {
        serverQuantity = route.request().postDataJSON().items[0]?.quantity || 0;
        return route.fulfill({ json: { success: true } });
      }
      return route.fulfill({ json: [{ product_id: 'preview-soybean', quantity: serverQuantity }] });
    });
    await page.route('**/api/customer-pricing/web/quotes', (route) => route.fulfill({ status: 503, json: { error: 'Quote unavailable in fixture' } }));
    await page.goto('/cart');
    await expect(page.locator('.cart-line .quantity span')).toHaveText('1');
    signedIn = true;
    await page.evaluate(() => window.dispatchEvent(new Event('pasalho:customer-auth-changed')));
    await expect(page.locator('.cart-line .quantity span')).toHaveText('3');
    expect(mergeCount).toBe(1);
    await page.reload();
    await expect(page.locator('.cart-line .quantity span')).toHaveText('3');
    expect(mergeCount).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem('pasalho-cart-source'))).toBeNull();
    await page.getByRole('button', { name: 'Increase quantity' }).click();
    await expect(page.locator('.cart-line .quantity span')).toHaveText('4');
    await page.reload();
    await expect(page.locator('.cart-line .quantity span')).toHaveText('4');
    await expect.poll(() => serverQuantity).toBe(4);
  });

  test('retries an interrupted merge with its original snapshot and keeps later edits', async ({ page, request }) => {
    test.skip(await hasServerCatalog(request), 'Fixture-specific test requires an empty server catalogue');
    await page.addInitScript(() => {
      localStorage.setItem('pasalho-cart-v1', JSON.stringify([{ product: {
        id: 'preview-soybean', sku: 'PUL-015', name: 'Soybean', slug: 'soybean', brand: 'Test', category: 'Pulses',
        image: '/placeholder-product.svg', description: '', price: 60, rating: 0, reviews: 0,
        availability: 'AVAILABLE', tags: [], specifications: {},
      }, qty: 2 }]));
      localStorage.setItem('pasalho-cart-source', 'e310ba54-a302-4a42-a2cf-673b1d006c16');
      localStorage.setItem('pasalho-cart-merge-pending', JSON.stringify({
        store_id: 'store-1', source_id: 'e310ba54-a302-4a42-a2cf-673b1d006c16',
        items: [{ product_id: 'preview-soybean', quantity: 1 }],
      }));
    });
    await page.route('**/api/public/checkout-status', (route) => route.fulfill({ json: { enabled: true } }));
    await page.route('**/api/auth/session/validate', (route) => route.fulfill({ json: { valid: true, customer: { id: 'customer-1' } } }));
    let savedQuantity = 0;
    await page.route('**/api/shopping-cart/merge-browser', async (route) => {
      expect(route.request().postDataJSON().items).toEqual([{ product_id: 'preview-soybean', quantity: 1 }]);
      await route.fulfill({ json: { cart_id: 'cart-1', merged: false, items: [{ product_id: 'preview-soybean', quantity: 3 }] } });
    });
    await page.route('**/api/shopping-cart/cart-1/items', (route) => {
      savedQuantity = route.request().postDataJSON().items[0].quantity;
      return route.fulfill({ json: { success: true } });
    });
    await page.route('**/api/customer-pricing/web/quotes', (route) => route.fulfill({ status: 503, json: { error: 'Quote unavailable in fixture' } }));
    await page.goto('/cart');
    await expect(page.locator('.cart-line .quantity span')).toHaveText('4');
    await expect.poll(() => savedQuantity).toBe(4);
    expect(await page.evaluate(() => localStorage.getItem('pasalho-cart-merge-pending'))).toBeNull();
  });

  test('shows a published weekly store schedule when website checkout opens', async ({ page }) => {
    await page.route('**/api/public/checkout-status', (route) => route.fulfill({ json: { enabled: true } }));
    await page.route('**/api/public/stores', (route) => route.fulfill({ json: [{
      id: 'store-1', name: 'PASALHO Birendranagar', address: 'Ward 6, Birendranagar, Surkhet',
      phone: '9800000011', hours: {
        monday: '09:00–18:00', tuesday: '09:00–18:00', wednesday: '09:00–18:00',
        thursday: '09:00–18:00', friday: '09:00–18:00', saturday: '09:00–18:00', sunday: 'Closed',
      },
    }] }));
    await page.goto('/stores');
    await expect(page.getByRole('heading', { name: 'Pasalho stores in Birendranagar, Surkhet' })).toBeVisible();
    await expect(page.getByText('Monday: 09:00–18:00')).toBeVisible();
    await expect(page.getByText('Sunday: Closed')).toBeVisible();
  });

  test('hides unverified campaign, discounts and availability claims', async ({ page, isMobile, request }) => {
    test.skip(await hasServerCatalog(request), 'Fixture-specific test requires an empty server catalogue');
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'PASALHO is coming to Birendranagar.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'preety swestka offer' })).toHaveCount(0);
    await expect(page.getByText('LIVE OFFERS')).toHaveCount(0);
    await expect(page.getByText('Cash on delivery · Store pickup')).toHaveCount(0);
    await expect(page.getByText('Catalogue preview · WhatsApp requests only')).toBeVisible();

    await page.goto('/shop');
    const productCards = page.locator('.product-card');
    await expect(productCards.first()).toBeVisible();
    await expect(productCards.first().locator('.illustrative-badge')).toHaveText('Illustrative photo');
    await expect(productCards.first().locator('img')).toHaveAttribute('src', /soybean\.webp/);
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
    await expect(page.getByRole('dialog', { name: /Cart/ })).toHaveCount(0);
    const quantity = productCards.first().locator('output');
    await expect(quantity).toHaveText('1');
    await productCards.first().getByRole('button', { name: 'Increase quantity of Soybean' }).click();
    await expect(quantity).toHaveText('2');
    await productCards.first().getByRole('button', { name: 'Decrease quantity of Soybean' }).click();
    await expect(quantity).toHaveText('1');
    await productCards.first().getByRole('button', { name: 'Decrease quantity of Soybean' }).click();
    await expect(quantity).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Review request/ })).toHaveCount(0);
    await productCards.first().getByRole('button', { name: 'Add to WhatsApp request' }).click();
    await page.getByRole('button', { name: 'Review request · 1' }).click();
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

  test('keeps founding signup closed until its privacy approval flag is enabled', async ({ page, isMobile }) => {
    await page.goto('/');
    const invitation = page.getByRole('dialog', { name: 'Be One of Our First 1,000 Members' });
    if (process.env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true') {
      await expect(invitation).toBeVisible({ timeout: 4000 });
      await expect(invitation.getByRole('link', { name: 'Join Founding 1000 — FREE' })).toHaveAttribute('href', 'https://tally.so/r/larWB6');
      await invitation.getByRole('button', { name: 'Close membership invitation' }).click();
    } else {
      await page.waitForTimeout(1500);
      await expect(invitation).toHaveCount(0);
    }
    if (isMobile) await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('navigation').getByRole('link', { name: /membership|founding|join/i })).toHaveCount(0);
    await page.reload();
    if (process.env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true') await expect(invitation).toBeVisible({ timeout: 4000 });
    else await expect(invitation).toHaveCount(0);
    await page.goto('/founders');
    await expect(page).toHaveURL(/\/launch-info/);
    await page.goto('/membership');
    await expect(page).toHaveURL(/\/launch-info/);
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
    expect(href).toMatch(/^https:\/\/wa\.me\/9779713256553\?text=/);
    const message = new URL(href!).searchParams.get('text') || '';
    expect(message).toMatch(/WA-\d{6}-[A-F0-9]{16}/);
    expect(message).toContain('QA Pasalho Customer');
    expect(message).toContain('9912345678');
    expect(message).toContain('Soybean');
    expect(message).toContain('Soybean (1 kg pack)');
    expect(message).toContain('Ward 6, Birendranagar, Surkhet');
    expect(message).toContain('Please confirm stock, final price, delivery charge');
    await expect(page.getByText(/must press Send/i)).toBeVisible();
    expect(message).toContain('[SKU:');
    await page.getByRole('button', { name: 'Edit order details' }).click();
    await page.getByRole('button', { name: 'Review WhatsApp message' }).click();
    await expect(page.getByRole('link', { name: /Open WhatsApp/ })).toHaveAttribute('href', href!);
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
    const card = page.locator('.product-card').first();
    await expect(card.getByText('Currently unavailable')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Add to WhatsApp request' })).toHaveCount(0);
    await page.goto('/whatsapp-order');
    await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
  });

  test('shows working prelaunch navigation and contact with an empty cart', async ({ page, isMobile }) => {
    await page.goto('/');
    await expect(page.getByRole('dialog', { name: /store/i })).toHaveCount(0);
    await expect(page.locator('.quick-hero').getByRole('link', { name: 'Browse products' })).toHaveAttribute('href', '/shop');
    await expect(page.getByRole('link', { name: isMobile ? 'Chat with PASALHO' : 'Ask PASALHO a question on WhatsApp' })).toHaveAttribute('href', /wa\.me\/9779713256553/);
    await expect(page.locator('.whatsapp-enquiry')).not.toContainText('2');
    if (isMobile) {
      const links = page.getByRole('navigation', { name: 'Mobile bottom navigation' }).locator('a');
      await expect(links).toHaveCount(5);
      await expect(links.nth(2)).toHaveAttribute('href', 'https://wa.me/9779713256553');
      await expect(links.nth(3)).toHaveAttribute('href', '/stores');
      const boxes = await links.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().width));
      expect(Math.max(...boxes) - Math.min(...boxes)).toBeLessThan(2);
    }
    await page.goto('/stores');
    await expect(page.getByRole('heading', { name: 'Store opening details' })).toBeVisible();
    await expect(page.getByText('PASALHO Birendranagar', { exact: true })).toHaveCount(0);
    await page.goto('/contact');
    await expect(page.getByRole('link', { name: 'Chat on WhatsApp' })).toHaveAttribute('href', /wa\.me\/9779713256553/);
    await expect(page.getByRole('link', { name: /Call \+977/ })).toHaveCount(0);
    await expect(page.getByText(/public store phone will be published after/i)).toBeVisible();
    await expect(page.locator('main form')).toHaveCount(0);
    await page.goto('/shop');
    const addButton = page.locator('.product-card').first().getByRole('button', { name: 'Add to WhatsApp request' });
    await expect(addButton).toBeVisible();
    await addButton.click();
    const reviewButton = page.getByRole('button', { name: 'Review request · 1' });
    await reviewButton.click();
    await expect(page.getByRole('dialog', { name: /Cart/ })).toBeVisible();
    expect(await page.locator('.mobile-nav').evaluate((element) => (element as HTMLElement).inert)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /Cart/ })).toHaveCount(0);
    await expect(reviewButton).toBeFocused();
  });

  test('fits representative viewport widths without hiding the main actions', async ({ page }, testInfo) => {
    for (const width of [320, 360, 390, 430, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'PASALHO is coming to Birendranagar.' })).toBeVisible();
      const metrics = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, viewportWidth: window.innerWidth }));
      expect(metrics.scrollWidth, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(metrics.viewportWidth + 1);
      const browse = page.locator('.quick-hero').getByRole('link', { name: 'Browse products' });
      const stores = page.locator('.quick-hero').getByRole('link', { name: 'Store updates' });
      await expect(browse).toBeVisible();
      await expect(stores).toBeVisible();
      if (width <= 430) {
        const storesBox = await stores.boundingBox(), browseBox = await browse.boundingBox();
        expect(storesBox!.y + storesBox!.height).toBeLessThan(844);
        expect(browseBox!.y + browseBox!.height).toBeLessThan(844);
      }
      if (width === 390 && testInfo.project.name === 'chromium-mobile') await page.screenshot({ path: 'artifacts/phase1-after-mobile.png', fullPage: true });
      if (width === 1280 && testInfo.project.name === 'chromium-desktop') await page.screenshot({ path: 'artifacts/phase1-after-desktop.png', fullPage: true });
    }
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/shop');
    await expect(page.locator('.product-card').first()).toBeVisible();
    const availableCard = page.locator('.product-card').filter({ has: page.getByRole('button', { name: 'Add to WhatsApp request' }) }).first();
    const productName = await availableCard.locator('h3').textContent();
    await availableCard.getByRole('button', { name: 'Add to WhatsApp request' }).click();
    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: productName?.trim() || 'Product' })).toBeVisible();
    await expect(page.locator('.cart-line .quantity')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
  });

  test('sorts the catalogue as labelled', async ({ page, request }) => {
    test.skip(await hasServerCatalog(request), 'Fixture-specific test requires an empty server catalogue');
    await page.route('**/api/public/products**', async (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
      { id: 'older', name: 'Soybean', sku: 'PUL-015', category_name: 'Pulses', price: 60, pack_size: '1 kg', unit: 'pack', availability_status: 'AVAILABLE', created_at: '2026-01-01T00:00:00Z' },
      { id: 'newer', name: 'Chana Dal', sku: 'PUL-016', category_name: 'Pulses', price: 200, pack_size: '500 g', unit: 'pack', availability_status: 'AVAILABLE', created_at: '2026-11-01T00:00:00Z' },
    ]) }));
    await page.goto('/shop');
    await page.getByLabel('Sort by').selectOption('new');
    await expect(page.locator('.product-card h3').first()).toHaveText('Chana Dal');
    await page.getByLabel('Sort by').selectOption('low');
    await expect(page.locator('.product-card h3').first()).toHaveText('Soybean');
  });

  test('uses an admin product image ahead of the temporary illustration', async ({ page, request }) => {
    test.skip(await hasServerCatalog(request), 'Fixture-specific test requires an empty server catalogue');
    await page.route('**/api/public/products**', async (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{
      id: 'preview-soybean', name: 'Soybean', sku: 'PUL-015', category_name: 'Pulses',
      price: 60, image_url: '/placeholder-product.svg', availability_status: 'AVAILABLE',
    }]) }));
    await page.goto('/shop');
    await expect(page.locator('.product-card').first()).toBeVisible();
    await expect(page.locator('.product-card .illustrative-badge')).toHaveCount(0);
    await expect(page.locator('.product-card img').first()).toHaveAttribute('src', /placeholder-product\.svg/);
  });

  test('replaces the known incorrect sugar import until its admin image changes', async ({ page, request }) => {
    test.skip(await hasServerCatalog(request), 'Fixture-specific test requires an empty server catalogue');
    const badSugarImage = 'https://res.cloudinary.com/zpbmmcl8/image/upload/v1791803665/pasalho/products/product-1791803663-0b337a7b-0679-466a-8b01-530a236d100b.jpg';
    await page.route('**/api/public/products**', async (route) => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify([{
        id: 'preview-sugar', name: 'Sugar 1 kg', sku: 'SUGAR001', category_name: 'Essentials',
        price: 120, image_url: badSugarImage, availability_status: 'AVAILABLE',
      }]),
    }));
    await page.goto('/shop');
    await expect(page.locator('.product-card .illustrative-badge')).toHaveText('Illustrative photo');
    await expect(page.locator('.product-card img').first()).toHaveAttribute('src', /sugar\.webp/);

    await page.route('**/api/public/products**', async (route) => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify([{
        id: 'preview-sugar', name: 'Sugar 1 kg', sku: 'SUGAR001', category_name: 'Essentials',
        price: 120, image_url: '/placeholder-product.svg', availability_status: 'AVAILABLE',
      }]),
    }));
    await page.reload();
    await expect(page.locator('.product-card .illustrative-badge')).toHaveCount(0);
    await expect(page.locator('.product-card img').first()).toHaveAttribute('src', /placeholder-product\.svg/);
  });

  test('admin checkout switch opens and closes the preview without a code change', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium-desktop', 'One switch test is enough for the shared QA database');
    test.skip(!process.env.QA_BOOTSTRAP_ADMIN_PASSWORD, 'Requires isolated QA staff credentials');
    await page.unroute('**/api/public/**');
    await page.goto('/staff-login');
    await page.getByLabel('Username').fill('admin');
    await page.getByLabel('Password').fill(process.env.QA_BOOTSTRAP_ADMIN_PASSWORD!);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/operations\/dashboard$/);
    await page.goto('/admin/settings');
    await expect(page.getByRole('heading', { name: 'Website checkout' })).toBeVisible();
    const open = page.getByRole('button', { name: 'Open website checkout' });
    await expect(open).toBeEnabled();
    try {
      await open.click();
      const openDialog = page.getByRole('dialog', { name: 'Open website checkout' });
      await openDialog.getByRole('textbox', { name: 'Type OPEN CHECKOUT to confirm' }).fill('OPEN CHECKOUT');
      await openDialog.getByRole('button', { name: 'Open checkout' }).click();
      await expect(page.getByRole('button', { name: 'Close website checkout' })).toBeVisible();
      await page.goto('/checkout');
      await expect(page).toHaveURL(/\/checkout$/);
      await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
      await page.goto('/admin/settings');
      const close = page.getByRole('button', { name: 'Close website checkout' });
      await expect(close).toBeVisible();
      await close.click();
      const closeDialog = page.getByRole('dialog', { name: 'Close website checkout' });
      await closeDialog.getByRole('textbox', { name: 'Type CLOSE CHECKOUT to confirm' }).fill('CLOSE CHECKOUT');
      await closeDialog.getByRole('button', { name: 'Close checkout' }).click();
      await expect(page.getByRole('button', { name: 'Open website checkout' })).toBeVisible();
    } finally {
      // Restore the shared QA database even if an assertion fails mid-flow.
      const statusResponse = await page.request.get('/api/public/checkout-status');
      const status = await statusResponse.json() as { enabled?: boolean };
      if (status.enabled) {
        const cookies = await page.context().cookies();
        const csrf = cookies.find((cookie) => cookie.name === 'csrf_token')?.value || '';
        const response = await page.request.patch('/api/admin/checkout-control', {
          headers: { 'x-csrf-token': csrf },
          data: { enabled: false, confirmation: 'CLOSE CHECKOUT' },
        });
        expect(response.ok(), 'QA cleanup should close checkout').toBe(true);
      }
    }
    await page.goto('/checkout');
    await expect(page).toHaveURL(/\/launch-info$/);
  });
});
