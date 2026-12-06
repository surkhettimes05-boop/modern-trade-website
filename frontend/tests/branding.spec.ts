import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test('Founding 1000 invitation opens one second after homepage mount', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'The timer is shared across layouts');
  test.skip(process.env.PASALHO_BROWSE_ONLY !== 'true', 'The invitation appears only in pre-launch mode');
  test.skip(process.env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED !== 'true', 'The signup is closed until privacy approval');
  await page.clock.install();
  await page.clock.pauseAt(new Date());
  await page.goto('/');
  await expect(page.locator('.site-header .brand-logo-symbol')).toBeVisible();
  const invitation = page.getByRole('dialog', { name: 'Be One of Our First 1,000 Members' });
  await page.clock.runFor(999);
  await expect(invitation).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(invitation).toBeVisible();
});

test('PASALHO branding assets render on desktop and mobile', async ({ page, request }, testInfo) => {
  for (const asset of ['/pasalho-logo.png', '/pasalho-icon-192.png', '/pasalho-icon-512.png', '/apple-touch-icon.png', '/favicon.ico', '/pasalho-social.png', '/manifest.webmanifest']) {
    const response = await request.get(asset);
    expect(response.status(), `${asset} must be served`).toBe(200);
  }
  await page.goto('/');
  await expect(page.locator('.site-header .brand-logo-symbol')).toBeVisible();
  await expect(page.locator('footer .brand-logo-symbol')).toBeVisible();
  await expect(page.locator('link[rel="icon"][href^="/favicon.ico"]')).toHaveCount(1);
  if (process.env.PASALHO_BROWSE_ONLY !== 'true') {
    const viewport = page.viewportSize();
    if (viewport && viewport.width < 800) {
      await page.getByRole('button', { name: 'Menu' }).click();
      await expect(page.locator('.mobile-panel .brand-logo-symbol')).toBeVisible();
      await expect(page.locator('.mobile-nav .brand-logo-symbol')).toBeVisible();
    }
    return;
  }
  mkdirSync('artifacts', { recursive: true });
  const invitation = page.getByRole('dialog', { name: 'Be One of Our First 1,000 Members' });
  if (process.env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true') {
    await expect(invitation).toBeVisible({ timeout: 4000 });
    await expect(invitation.locator('.brand-logo-symbol')).toBeVisible();
    await expect(invitation.getByRole('link', { name: 'Join Founding 1000 — FREE' })).toHaveAttribute('href', 'https://tally.so/r/larWB6');
    await expect(invitation.getByRole('link', { name: 'Join Founding 1000 — FREE' })).toHaveCSS('color', 'rgb(255, 255, 255)');
    if (testInfo.project.name.startsWith('chromium-')) await page.screenshot({ path: `artifacts/branding-invitation-${testInfo.project.name}.png` });
    await page.keyboard.press('Escape');
    await expect(invitation).toHaveCount(0);
    await page.reload();
    await expect(invitation).toBeVisible({ timeout: 4000 });
    await invitation.getByRole('button', { name: 'Maybe later' }).click();
    await page.goto('/shop');
    await page.goto('/');
    await expect(invitation).toBeVisible({ timeout: 4000 });
    await invitation.getByRole('button', { name: 'Maybe later' }).click();
  } else {
    await page.waitForTimeout(1500);
    await expect(invitation).toHaveCount(0);
  }
  const viewport = page.viewportSize();
  if (viewport && viewport.width < 800) {
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.locator('.mobile-panel .brand-logo-symbol')).toBeVisible();
    await expect(page.locator('.mobile-nav .brand-logo-symbol')).toBeVisible();
    await page.getByRole('button', { name: 'Menu' }).click();
  }
  if (testInfo.project.name.startsWith('chromium-')) await page.screenshot({ path: `artifacts/branding-home-${testInfo.project.name}.png` });
});
