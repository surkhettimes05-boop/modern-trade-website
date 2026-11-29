import { webCheckoutAcceptingOrders } from "../webCheckoutControlService.js";

const openFlag = (async () => ({ rows: [{ default_value: true }] })) as unknown as Parameters<typeof webCheckoutAcceptingOrders>[0];
const closedFlag = (async () => ({ rows: [] })) as unknown as Parameters<typeof webCheckoutAcceptingOrders>[0];

describe("production website checkout", () => {
  const production = { NODE_ENV: "production" };

  it("stays closed when SMS is missing or misconfigured, even if the stored flag is open", async () => {
    expect(await webCheckoutAcceptingOrders(openFlag, production)).toBe(false);
    expect(await webCheckoutAcceptingOrders(openFlag, { ...production, SMS_PROVIDER: "unconfigured" })).toBe(false);
    expect(await webCheckoutAcceptingOrders(openFlag, { ...production, SMS_PROVIDER: "twilio_verify" })).toBe(false);
  });

  it("opens only when Twilio Verify and the admin flag are both ready", async () => {
    const configured = {
      ...production,
      SMS_PROVIDER: "twilio_verify",
      TWILIO_ACCOUNT_SID: "ACtest",
      TWILIO_AUTH_TOKEN: "token",
      TWILIO_VERIFY_SERVICE_SID: "VAtest",
    };
    expect(await webCheckoutAcceptingOrders(openFlag, configured)).toBe(true);
    expect(await webCheckoutAcceptingOrders(closedFlag, configured)).toBe(false);
  });
});
