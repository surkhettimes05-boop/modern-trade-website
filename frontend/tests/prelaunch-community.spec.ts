import { expect, test } from '@playwright/test';

test('community and supplier enquiries prepare drafts without submissions', async ({ page }) => {
  await page.goto('/build-with-us');
  await expect(page.getByRole('heading', { name: 'Build PASALHO with us.' })).toBeVisible();
  const suggestions = page.getByRole('link', { name: 'Suggest on WhatsApp' });
  await expect(suggestions).toHaveCount(3);
  for (const link of await suggestions.all()) {
    const url = new URL((await link.getAttribute('href'))!);
    expect(url.hostname).toBe('wa.me');
    expect(url.searchParams.get('text')).toContain('PASALHO');
  }
  await page.goto('/suppliers');
  const supplier = page.getByRole('link', { name: 'Prepare supplier enquiry on WhatsApp' });
  await expect(supplier).toBeVisible();
  const url = new URL((await supplier.getAttribute('href'))!);
  expect(url.hostname).toBe('wa.me');
  expect(url.searchParams.get('text')).toContain('Wholesale prices');
  expect(url.searchParams.get('text')).toContain('Delivery to Birendranagar');
});

test('founding page respects existing signup gate', async ({ page }) => {
  await page.route('**/api/founders/me', route => route.fulfill({ status: 401, json: {} }));
  const response = await page.goto('/founding-1000');
  if (process.env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true') {
    await expect(page.getByRole('link', { name: 'Sign in to join or view your pass' })).toHaveAttribute('href', '/account?next=/founding-1000');
    await expect(page.getByRole('link', { name: 'Read our registration privacy notice.' })).toHaveAttribute('href', '/privacy');
  } else {
    expect(response?.status()).toBe(404);
  }
});
