import { webCheckoutAcceptingOrders } from "../webCheckoutControlService.js";

const openFlag = (async () => ({ rows: [{ default_value: true }] })) as unknown as Parameters<typeof webCheckoutAcceptingOrders>[0];
const closedFlag = (async () => ({ rows: [] })) as unknown as Parameters<typeof webCheckoutAcceptingOrders>[0];

describe("production website checkout", () => {
  const production = { NODE_ENV: "production" };

  it("stays closed when Google verification is not configured, even if the stored flag is open", async () => {
    expect(await webCheckoutAcceptingOrders(openFlag, production)).toBe(false);
    expect(await webCheckoutAcceptingOrders(openFlag, { ...production, SMS_PROVIDER: "twilio_verify" })).toBe(false);
  });

  it("opens only when Firebase Google and the admin flag are both ready", async () => {
    const configured = {
      ...production,
      FIREBASE_PROJECT_ID: "pasalho-test",
    };
    expect(await webCheckoutAcceptingOrders(openFlag, configured)).toBe(true);
    expect(await webCheckoutAcceptingOrders(closedFlag, configured)).toBe(false);
  });
});
