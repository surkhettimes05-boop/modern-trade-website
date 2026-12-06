import { expect, test } from '@playwright/test';
import { mapProduct } from '../src/lib/catalog';

const fallbackProduct = {
  id: '123e4567-e89b-42d3-a456-426614174101', sku: 'FAV-RICE',
  name: 'Favorite Rice', category_name: 'Rice', price: 120,
  availability_status: 'AVAILABLE',
};

test('a signed-in customer saves and removes a product across pages', async ({ page, request }) => {
  const response = await request.get('/api/public/products?limit=2500');
  const rows: unknown = response.ok() ? await response.json() : [];
  const publishedRow = Array.isArray(rows)
    ? rows.find((row) => row && typeof row === 'object' && Number(row.price) > 0) as Record<string, unknown> | undefined
    : undefined;
  const productRow = publishedRow || fallbackProduct;
  const product = mapProduct(productRow);
  let saved = false;
  await page.addInitScript(() => { localStorage.setItem('pasalho-location-dismissed', '1'); });
  await page.route('**/api/public/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const body = pathname.endsWith('/products') ? [productRow]
      : pathname.endsWith('/categories') ? [{ id: 'rice', name: 'Rice' }]
      : pathname.endsWith('/stores') ? [{ id: '123e4567-e89b-42d3-a456-426614174102', name: 'Test Store' }]
        : pathname.endsWith('/checkout-status') ? { enabled: true } : [];
    await route.fulfill({ json: body });
  });
  await page.route('**/api/auth/session/validate', (route) => route.fulfill({ json: { valid: true, customer: { id: '123e4567-e89b-42d3-a456-426614174103' } } }));
  await page.route('**/api/shopping-cart**', (route) => route.fulfill({ json: route.request().method() === 'POST' ? { id: 'cart-1' } : [] }));
  await page.route('**/api/customer/favorites**', async (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ product_id: product.id });
      saved = true;
      return route.fulfill({ json: { product_id: product.id, saved } });
    }
    if (method === 'DELETE') {
      saved = false;
      return route.fulfill({ json: { product_id: product.id, saved } });
    }
    return route.fulfill({ json: saved ? [{ product_id: product.id, name: product.name, created_at: new Date().toISOString() }] : [] });
  });

  await page.goto(`/product/${product.slug}`);
  const zoomButton = page.getByRole('button', { name: 'Zoom product image' });
  await expect(zoomButton).toBeEnabled();
  await zoomButton.click();
  await expect(page.getByRole('dialog', { name: 'Product image preview' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Product image preview' })).toBeHidden();
  await page.goto('/');
  const cardSaveButton = page.getByRole('button', { name: `Save ${product.name} to favorites` }).first();
  await expect(cardSaveButton).toBeEnabled();
  await cardSaveButton.click();
  await expect(page.getByRole('button', { name: `Remove ${product.name} from favorites` }).first()).toHaveAttribute('aria-pressed', 'true');
  await page.goto(`/product/${product.slug}`);
  await expect(page.getByRole('button', { name: 'Saved to favorites' })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/account/favorites');
  await expect(page.getByRole('heading', { name: product.name })).toBeVisible();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('No saved products yet.')).toBeVisible();
  await page.goto(`/product/${product.slug}`);
  await expect(page.getByRole('button', { name: 'Save to favorites' })).toHaveAttribute('aria-pressed', 'false');
});
