import { expect, test } from '@playwright/test';

const productId = '123e4567-e89b-42d3-a456-426614174101';

test('a signed-in customer saves and removes a product across pages', async ({ page }) => {
  let saved = false;
  await page.addInitScript(() => { localStorage.setItem('pasalho-location-dismissed', '1'); });
  await page.route('**/api/public/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const body = pathname.endsWith('/products') ? [{
      id: productId, sku: 'FAV-RICE', name: 'Favorite Rice', category_name: 'Rice',
      price: 120, availability_status: 'AVAILABLE',
    }] : pathname.endsWith('/categories') ? [{ id: 'rice', name: 'Rice' }]
      : pathname.endsWith('/stores') ? [{ id: '123e4567-e89b-42d3-a456-426614174102', name: 'Test Store' }]
        : pathname.endsWith('/checkout-status') ? { enabled: true } : [];
    await route.fulfill({ json: body });
  });
  await page.route('**/api/auth/session/validate', (route) => route.fulfill({ json: { valid: true, customer: { id: '123e4567-e89b-42d3-a456-426614174103' } } }));
  await page.route('**/api/shopping-cart**', (route) => route.fulfill({ json: route.request().method() === 'POST' ? { id: 'cart-1' } : [] }));
  await page.route('**/api/customer/favorites**', async (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ product_id: productId });
      saved = true;
      return route.fulfill({ json: { product_id: productId, saved } });
    }
    if (method === 'DELETE') {
      saved = false;
      return route.fulfill({ json: { product_id: productId, saved } });
    }
    return route.fulfill({ json: saved ? [{ product_id: productId, name: 'Favorite Rice', created_at: new Date().toISOString() }] : [] });
  });

  await page.goto('/product/favorite-rice');
  const zoomButton = page.getByRole('button', { name: 'Zoom product image' });
  await expect(zoomButton).toBeEnabled();
  await zoomButton.click();
  await expect(page.getByRole('dialog', { name: 'Product image preview' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Product image preview' })).toBeHidden();
  const saveButton = page.getByRole('button', { name: 'Save to favorites' });
  await expect(saveButton).toBeEnabled();
  await saveButton.click();
  await expect(page.getByRole('button', { name: 'Saved to favorites' })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/account/favorites');
  await expect(page.getByRole('heading', { name: 'Favorite Rice' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('No saved products yet.')).toBeVisible();
  await page.goto('/product/favorite-rice');
  await expect(page.getByRole('button', { name: 'Save to favorites' })).toHaveAttribute('aria-pressed', 'false');
});
