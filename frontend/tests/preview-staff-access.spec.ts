import { expect, test } from '@playwright/test';
import {
  isBrowseOnly,
  isClosedCustomerRoute,
  isStaffManagementApi,
  isStaffManagementRoute,
  shouldBlockBrowseOnlyMutation,
} from '../src/lib/publicLaunch';

test('production preview keeps staff pages reachable without opening customer routes', () => {
  expect(isBrowseOnly({ ...process.env, VERCEL_ENV: 'production' })).toBe(true);
  expect(isBrowseOnly({ ...process.env, VERCEL_ENV: 'preview' })).toBe(true);

  for (const path of ['/staff-login', '/admin', '/admin/content/campaigns', '/operations/dashboard']) {
    expect(isStaffManagementRoute(path)).toBe(true);
    expect(isClosedCustomerRoute(path)).toBe(false);
  }

  for (const path of ['/checkout', '/account', '/membership', '/founders', '/loyalty', '/creator', '/r/example']) {
    expect(isClosedCustomerRoute(path)).toBe(true);
    expect(isStaffManagementRoute(path)).toBe(false);
  }

  for (const path of ['/cart', '/whatsapp-order']) {
    expect(isClosedCustomerRoute(path)).toBe(false);
    expect(isStaffManagementRoute(path)).toBe(false);
  }
});

test('only staff API namespaces may mutate during preview', () => {
  expect(shouldBlockBrowseOnlyMutation('/api/web-vitals', 'POST')).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/web-vitals/other', 'POST')).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/web-vitals', 'PUT')).toBe(true);
  for (const path of ['/api/operations-auth/login', '/api/operations-auth/logout', '/api/admin/products', '/api/admin/campaigns', '/api/creators', '/api/pos/sale', '/api/shifts', '/api/receiving', '/api/receiving/123/complete', '/api/transfers', '/api/transfers/123/receive']) {
    expect(isStaffManagementApi(path)).toBe(true);
    expect(shouldBlockBrowseOnlyMutation(path, 'POST')).toBe(false);
  }

  for (const path of ['/api/checkout', '/api/orders', '/api/auth/register', '/api/admin-malicious/products', '/api/pos-malicious/sale', '/api/receiving-malicious/123', '/api/transfers-malicious/123', '/api/creator-portal/signup']) {
    expect(isStaffManagementApi(path)).toBe(false);
    expect(shouldBlockBrowseOnlyMutation(path, 'POST')).toBe(true);
    expect(shouldBlockBrowseOnlyMutation(path, 'GET')).toBe(false);
  }
});

test('membership remains closed while the approved creator portal can open', () => {
  const production = { ...process.env, VERCEL_ENV: 'production' };
  expect(isClosedCustomerRoute('/membership', production)).toBe(true);
  expect(isClosedCustomerRoute('/creator', production)).toBe(true);
  expect(isClosedCustomerRoute('/founders', {
    ...production,
    NEXT_PUBLIC_ENABLE_MEMBERSHIP: 'true',
    NEXT_PUBLIC_ENABLE_CREATOR_PORTAL: 'true',
  })).toBe(true);
  expect(isClosedCustomerRoute('/founders/claim', production)).toBe(true);

  const membership = { ...production, NEXT_PUBLIC_ENABLE_MEMBERSHIP: 'true' };
  expect(isClosedCustomerRoute('/membership', membership)).toBe(true);
  expect(isClosedCustomerRoute('/account', membership)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/membership/enroll', 'POST', membership)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/auth/google', 'POST', membership)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/auth/otp/request', 'POST', membership)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/membership/admin', 'POST', membership)).toBe(true);

  const creator = { ...production, NEXT_PUBLIC_ENABLE_CREATOR_PORTAL: 'true' };
  expect(isClosedCustomerRoute('/creator', creator)).toBe(false);
  expect(isClosedCustomerRoute('/r/creator-code', creator)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/creator-portal/google', 'POST', creator)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/creator-portal/otp/request', 'POST', creator)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/creator-portal/logout', 'POST', creator)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/creator-portal/overview', 'POST', creator)).toBe(true);
});

test('the backend checkout state opens customer routes and mutations together', () => {
  const production = { ...process.env, VERCEL_ENV: 'production' };
  expect(isClosedCustomerRoute('/checkout', production, false)).toBe(true);
  expect(isClosedCustomerRoute('/checkout', production, true)).toBe(false);
  expect(isClosedCustomerRoute('/account', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/checkout/cod', 'POST', production, false)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/checkout/cod', 'POST', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/shopping-cart/merge-browser', 'POST', production, false)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/shopping-cart/merge-browser', 'POST', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/shopping-cart/merge-browser/extra', 'POST', production, true)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/auth/google', 'POST', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/auth/otp/request', 'POST', production, true)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/auth/logout', 'POST', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/customer-pricing/web/prices', 'POST', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/customer/favorites', 'POST', production, false)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/customer/favorites', 'POST', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/customer/favorites/123e4567-e89b-12d3-a456-426614174000', 'DELETE', production, false)).toBe(true);
  expect(shouldBlockBrowseOnlyMutation('/api/customer/favorites/123e4567-e89b-12d3-a456-426614174000', 'DELETE', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/consent/withdraw', 'POST', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/addresses/123e4567-e89b-12d3-a456-426614174000', 'PUT', production, true)).toBe(false);
  expect(shouldBlockBrowseOnlyMutation('/api/other-mutation', 'POST', production, true)).toBe(true);
});
