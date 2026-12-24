import { expect, test } from '@playwright/test';
import { mapProduct, productForSlug, publishedProducts, searchProducts } from '../src/lib/catalog';

const listings = [
  { id: 'one', name: 'Basmati Rice', pack_size: '5kg', price: 520 },
  { id: 'two', name: 'Steam Rice', pack_size: '25 kg', price: 1900 },
  { id: 'three', name: 'Masoor Dal', pack_size: '500 g', price: 90 },
  { id: 'four', name: 'तोरीको तेल', pack_size: '१ लिटर', price: 300 },
  { id: 'five', name: 'Toilet cleaner', description: 'Low price', sku: 'TC-01', price: 170 },
];

test('search respects script, whole grocery terms, pack sizes and SKUs', () => {
  const products = listings.map(mapProduct);
  const ids = (query: string) => searchProducts(products, query).map(product => product.id);
  expect(ids('चामल ५ किलो')).toEqual(['one']);
  expect(ids('chamal 25kg')).toEqual(['two']);
  expect(ids('मसुरो दाल ५०० ग्राम')).toEqual(['three']);
  expect(ids('oil 1l')).toEqual(['four']);
  expect(ids('दाल')).toEqual(['three']);
  expect(ids('TC-01')).toEqual(['five']);
  expect(ids('दही')).toEqual([]);
  expect(ids('  ')).toHaveLength(5);
  expect(products[3].slug).toBe('item-four');
});

test('community routes have their own canonical URLs and sitemap entries', async ({ page, request }) => {
  const xml = await (await request.get('/sitemap.xml')).text();
  for (const path of ['/build-with-us', '/suppliers', '/launch-info']) {
    expect(xml).toContain(path + '</loc>');
    await page.goto(path);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(path + '$'));
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', new RegExp(path + '$'));
  }
});

test.describe('prelaunch storefront', () => {
  test.skip(process.env.PASALHO_BROWSE_ONLY !== 'true' || process.env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true',
    'Default prelaunch experience with signup closed');

  test('suggestions stay local through review, language switch and edit', async ({ page }) => {
    const external: string[] = [];
    page.on('request', req => { if (req.url().includes('wa.me')) external.push(req.url()); });
    await page.goto('/');
    await page.locator('.quick-hero').getByRole('link', { name: 'Suggest a product' }).click();
    const form = page.locator('#suggest');
    await form.getByLabel('सामान वा ब्रान्ड').fill('   ');
    await form.getByRole('button', { name: 'सुझाव हेर्नुहोस्' }).click();
    await expect(form.getByRole('link')).toHaveCount(0);
    await form.getByLabel('सामान वा ब्रान्ड').fill('जिरा मसिनो & A+B');
    await form.getByLabel(/प्याकको/).fill('२० किलो');
    await form.getByRole('button', { name: 'सुझाव हेर्नुहोस्' }).click();
    const link = form.getByRole('link');
    const url = new URL((await link.getAttribute('href'))!);
    expect(url.origin + url.pathname).toBe('https://wa.me/9779713256553');
    expect(url.searchParams.get('text')).toContain('जिरा मसिनो & A+B\nप्याक — २० किलो');
    await form.getByRole('button', { name: 'English' }).click();
    await form.getByRole('button', { name: 'Edit' }).click();
    await expect(form.getByLabel('Product or brand')).toHaveValue('जिरा मसिनो & A+B');
    await form.getByLabel('Pack size').fill('');
    await expect(form.getByLabel('Pack size')).toHaveValue('');
    await form.getByRole('button', { name: 'Review suggestion' }).click();
    await expect(link).toHaveAccessibleName('Open WhatsApp');
    expect(new URL((await link.getAttribute('href'))!).searchParams.get('text')).not.toContain('Pack size');
    expect(external).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('a failed offers request does not hide the product catalogue', async ({ page, request }) => {
    const response = await request.get('/api/public/products?limit=2500');
    test.skip(response.ok() && (await response.json()).length > 0, 'Needs an empty server catalogue');
    await page.route('**/api/public/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/offers')) return route.fulfill({ status: 404 });
      return route.fulfill({ json: path.endsWith('/products') ? listings : [] });
    });
    await page.goto('/shop');
    await expect(page.locator('.product-card')).toHaveCount(5);
    await expect(page.getByText('The product catalogue is temporarily unavailable')).toHaveCount(0);
  });

  test('keyboard search selects matches and offers a way forward on a miss', async ({ page, request }) => {
    const response = await request.get('/api/public/products?limit=2500');
    test.skip(response.ok() && (await response.json()).length > 0, 'Needs an empty server catalogue');
    await page.route('**/api/public/**', route => route.fulfill({
      json: route.request().url().includes('/products') ? listings : [],
    }));
    await page.goto('/');
    const search = page.getByRole('combobox', { name: 'Search products' });
    await expect(page.locator('#suggest')).toBeVisible();
    await search.fill('चामल');
    await expect(page.getByRole('option')).toHaveCount(2);
    await search.press('ArrowDown');
    await expect(search).toHaveAttribute('aria-activedescendant', 'product-option-0');
    await search.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await page.keyboard.press('Control+k');
    await expect(search).toBeFocused();
    await search.fill('नभेटिएको');
    await expect(page.locator('.search-panel a')).toHaveAttribute('href', '/#suggest');
    await search.fill('चामल ५ किलो');
    await expect(page.getByRole('option')).toHaveCount(1);
    await search.press('ArrowUp');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/product\/basmati-rice$/);
  });
});

const variants = [
  { id: 'small', name: 'Jeera Masino Rice', pack_size: '5 kg', price: 450, availability_status: 'AVAILABLE' },
  { id: 'large', name: 'Jeera Masino Rice', pack_size: '20 kg', price: 1700, availability_status: 'AVAILABLE' },
  { id: 'mustard', name: 'तोरीको तेल 1L', price: 200 },
  { id: 'sunflower', name: 'सूर्यमुखी तेल 1L', price: 180 },
];

test('variant links survive reordering and never switch to a different remaining pack', () => {
  const products = publishedProducts(variants);
  const reversed = publishedProducts([...variants].reverse());
  expect(new Set(products.map(p => p.slug)).size).toBe(variants.length);
  for (const product of products) {
    expect(productForSlug(reversed, product.slug)?.id).toBe(product.id);
    expect(productForSlug(publishedProducts(variants.filter(row => row.id === product.id)), product.slug)?.id).toBe(product.id);
    expect(productForSlug(publishedProducts(variants.filter(row => row.id !== product.id)), product.slug)).toBeUndefined();
  }
  expect(productForSlug(products, 'jeera-masino-rice')).toBeUndefined();
  expect(searchProducts(products, 'जिरा मसिनो चामल २० किलो').map(p => p.id)).toEqual(['large']);
  expect(searchProducts(products, 'sunflower oil १ लिटर').map(p => p.id)).toEqual(['sunflower']);
});

test('Nepali queries give native names priority over English alternatives', () => {
  const products = publishedProducts([
    ...Array.from({ length: 10 }, (_, i) => ({ name: 'Premium Basmati Rice 5kg', id: String(i), price: 500 })),
    { name: 'बासमती चामल', id: 'ne', pack_size: '5kg', price: 500 },
  ]);
  expect(searchProducts(products, 'चामल')[0].id).toBe('ne');
  expect(searchProducts(products, 'बासमती ५ किलो')[0].id).toBe('ne');
  expect(searchProducts(products, 'basmati 5 kg')[0].id).not.toBe('ne');
});

test.describe('client catalogue recovery', () => {
  test.skip(process.env.PASALHO_BROWSE_ONLY !== 'true' || process.env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true',
    'Requires default prelaunch mode');
  test.beforeEach(async ({ page, request }) => {
    const response = await request.get('/api/public/products?limit=2500');
    test.skip(response.ok() && (await response.json()).length > 0, 'Needs an empty server catalogue');
    await page.route('**/api/public/**', route => route.fulfill({
      json: route.request().url().includes('/products') ? variants : [],
    }));
  });

  test('an old ambiguous link asks for the pack instead of guessing', async ({ page }) => {
    await page.goto('/product/jeera-masino-rice');
    await expect(page.getByRole('heading', { name: 'Choose a product or pack size' })).toBeVisible();
    await expect(page.locator('.buy-box')).toHaveCount(0);
    await page.getByRole('link', { name: /Jeera Masino Rice.*20 kg/ }).click();
    await expect(page.locator('.buy-box small').first()).toContainText('20 kg');
  });

  test('the chosen pack follows a mobile or desktop shopper into the WhatsApp request', async ({ page }) => {
    await page.goto('/shop');
    await expect(page.locator('.product-card')).toHaveCount(4);
    await expect(page.locator('.product-card').filter({ hasText: '20 kg' })).toHaveCount(1);
    await page.getByRole('combobox', { name: 'Search products' }).fill('जिरा मसिनो चामल २० किलो');
    await page.getByRole('option', { name: /20 kg/ }).click();
    await expect(page.locator('.buy-box small').first()).toContainText('20 kg');
    await page.getByRole('button', { name: 'Add to WhatsApp request' }).click();
    await expect(page.locator('.drawer-item')).toContainText('20 kg');
    await page.goto('/cart');
    await expect(page.locator('.cart-line')).toContainText('20 kg');
    await page.goto('/whatsapp-order');
    await expect(page.getByText('1 × Jeera Masino Rice · 20 kg')).toBeVisible();
  });

  test('a missed search becomes a private suggestion without losing an existing draft', async ({ page }) => {
    await page.goto('/shop');
    await expect(page.locator('.product-card')).toHaveCount(4);
    const search = page.getByRole('combobox', { name: 'Search products' });
    const product = page.getByLabel('सामान वा ब्रान्ड');
    const pack = page.getByLabel(/प्याकको/);
    await search.fill('तिलको तेल');
    await page.locator('.search-panel a').click();
    await expect(product).toHaveValue('तिलको तेल');
    await expect(page).toHaveURL(/\/#suggest$/);
    await pack.fill('१ लिटर');
    await search.fill('अचार');
    await page.locator('.search-panel a').click();
    await expect(product).toHaveValue('तिलको तेल');
    await expect(pack).toHaveValue('१ लिटर');
    await page.getByRole('button', { name: 'नयाँ सुझाव बनाउनुहोस्' }).click();
    await expect(product).toHaveValue('अचार');
    await expect(pack).toHaveValue('');
    const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
    expect(stored).not.toMatch(/तिलको तेल|अचार/);
  });

  test('delayed categories do not appear missing while products are ready', async ({ page }) => {
    let finish!: () => void;
    const gate = new Promise<void>(resolve => { finish = resolve; });
    await page.route('**/api/public/categories', async route => {
      await gate;
      await route.fulfill({ json: [{ id: 'rice', slug: 'rice', name: 'Everyday essentials' }] });
    });
    await page.goto('/category/rice');
    await page.getByRole('combobox', { name: 'Search products' }).fill('चामल');
    await expect(page.getByRole('option')).toHaveCount(2);
    await expect(page.getByText('Loading category…')).toBeVisible();
    finish();
    await expect(page.locator('.product-card')).toHaveCount(4);
  });

  for (const endpoint of ['categories', 'products']) {
    test('an unavailable ' + endpoint + ' feed is distinct from an empty category', async ({ page }) => {
      await page.route('**/api/public/categories', route => route.fulfill({
        json: [{ id: 'rice', slug: 'rice', name: 'Everyday essentials' }],
      }));
      await page.route('**/api/public/' + endpoint + '*', route => route.fulfill({ status: 404 }));
      await page.goto('/category/rice');
      await expect(page.getByRole('heading', { name: 'Catalogue temporarily unavailable' })).toBeVisible();
      await expect(page.getByText('Category not found')).toHaveCount(0);
    });
  }
});

test('prelaunch lock closes checkout and account routes', async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_PRELAUNCH_LOCK !== 'true');
  for (const path of ['/checkout', '/account']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/launch-info\/?$/);
  }
});
