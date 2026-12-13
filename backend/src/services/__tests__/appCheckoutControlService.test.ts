import { appCheckoutAcceptingOrders, appCheckoutReadiness } from "../appCheckoutControlService.js";
import { allReleaseApprovalGates } from "../webCheckoutReleaseApprovalService.js";

const readyCounts = {
  open_stores: 1,
  stores_with_hours: 1,
  published_products: 2,
  priced_products: 2,
  described_products: 2,
  sellable_products: 2,
  delivery_zones: 1,
};
const production = {
  NODE_ENV: "production",
  ENABLE_REAL_CUSTOMER_ORDERS: "true",
  ENABLE_REAL_APP_ORDERS: "true",
  SMS_PROVIDER: "twilio_verify",
  TWILIO_ACCOUNT_SID: "AC00000000000000000000000000000000",
  TWILIO_AUTH_TOKEN: "test-token",
  TWILIO_VERIFY_SERVICE_SID: "VA00000000000000000000000000000000",
};

const runWith = (options: { missingGate?: string; sellable?: number } = {}) =>
  (async (sql: string) => ({
    rows: sql.includes("WITH open_stores")
      ? [{ ...readyCounts, sellable_products: options.sellable ?? 2 }]
      : allReleaseApprovalGates
          .filter((gate) => gate.key !== options.missingGate && gate.key !== "google_identity")
          .map((gate) => ({ gate_key: gate.key, signer_name: "Launch reviewer",
            evidence_reference: `review/${gate.key}`, revoked_at: null })),
  })) as unknown as Parameters<typeof appCheckoutAcceptingOrders>[0];

describe("production native COD release gate", () => {
  it("requires the shared business checks and native identity signoff without requiring Google", async () => {
    const run = runWith();
    expect(await appCheckoutAcceptingOrders(run, production)).toBe(true);
    const checks = await appCheckoutReadiness(run, production);
    expect(checks.every((check) => check.ready)).toBe(true);
    expect(checks.some((check) => check.key === "approval:google_identity")).toBe(false);
    expect(checks.some((check) => check.key === "approval:app_identity")).toBe(true);
  });

  it("fails closed when either release setting, OTP provider, identity signoff, or stock is absent", async () => {
    expect(await appCheckoutAcceptingOrders(runWith(), { ...production, ENABLE_REAL_APP_ORDERS: "false" })).toBe(false);
    expect(await appCheckoutAcceptingOrders(runWith(), { ...production, TWILIO_VERIFY_SERVICE_SID: "" })).toBe(false);
    expect(await appCheckoutAcceptingOrders(runWith({ missingGate: "app_identity" }), production)).toBe(false);
    expect(await appCheckoutAcceptingOrders(runWith({ missingGate: "nepal_tax" }), production)).toBe(false);
    expect(await appCheckoutAcceptingOrders(runWith({ sellable: 0 }), production)).toBe(false);
  });
});
