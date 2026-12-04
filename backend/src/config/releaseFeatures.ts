export const PILOT_FEATURES = {
  publicWebsite: true,
  catalog: true,
  storeSelection: true,
  customerAccount: true,
  cart: true,
  codCheckout: true,
  pickupDelivery: true,
  orderHistory: true,
  staffLogin: true,
  basicPos: true,
  inventory: true,
  coreOperations: true,
  electronicPayments: false,
  loyalty: true,
  advancedAnalytics: false,
  externalTaxIntegration: false,
  returns: false,
  promotionEngine: false,
  memberPricing: false,
  customerSegments: false,
  offlineSync: false,
  hardwareDevices: false,
  externalCmsCdn: false,
  fiscalComplianceIntegration: false,
} as const;

const DEFERRED_ENV_FLAGS = [
  "ENABLE_ELECTRONIC_PAYMENTS",
  "ENABLE_ADVANCED_ANALYTICS",
  "ENABLE_EXTERNAL_TAX_INTEGRATION",
  "ENABLE_RETURNS",
  "ENABLE_PROMOTION_ENGINE",
  "ENABLE_MEMBER_PRICING",
  "ENABLE_CUSTOMER_SEGMENTS",
  "ENABLE_OFFLINE_SYNC",
  "ENABLE_HARDWARE_DEVICES",
  "ENABLE_EXTERNAL_CMS_CDN",
  "ENABLE_FISCAL_COMPLIANCE_INTEGRATION",
] as const;

export function validatePilotFeatureEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (env.NODE_ENV !== "production") return;
  const enabled = DEFERRED_ENV_FLAGS.filter((key) => env[key] === "true");
  if (enabled.length) {
    throw new Error(
      `Deferred pilot features cannot be enabled in production: ${enabled.join(", ")}`,
    );
  }
}

export function deferredFeatureEnabled(
  envName: (typeof DEFERRED_ENV_FLAGS)[number],
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.NODE_ENV !== "production" && env[envName] === "true";
}

export function memberPricingEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.ENABLE_MEMBER_PRICING === "true";
}

export function realCustomerOrdersEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  // Tests use disposable fixtures. All deployed and developer environments
  // must explicitly opt in before an order can be persisted.
  return env.NODE_ENV === "test" || env.ENABLE_REAL_CUSTOMER_ORDERS === "true";
}

export function webCustomerOrdersEnabled(
  adminSwitchOpen: boolean,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.NODE_ENV !== "production" || adminSwitchOpen;
}
