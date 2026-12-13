import { query } from "../database/connection.js";
import { appCheckoutSmsReady } from "../config/integrations.js";
import { appCustomerOrdersEnabled } from "../config/releaseFeatures.js";
import { webCheckoutReadiness, type CheckoutReadinessCheck } from "./webCheckoutControlService.js";
import { appIdentityApprovalGate, releaseApprovalChecks } from "./webCheckoutReleaseApprovalService.js";

type QueryFunction = typeof query;

export async function appCheckoutReadiness(
  run: QueryFunction = query,
  env: NodeJS.ProcessEnv = process.env,
): Promise<CheckoutReadinessCheck[]> {
  const webChecks = await webCheckoutReadiness(run, env);
  const appIdentity = await releaseApprovalChecks(run, [appIdentityApprovalGate]);
  const switchesReady = appCustomerOrdersEnabled(env);
  const smsReady = appCheckoutSmsReady(env);
  return [
    { key: "app_switches", label: "Native order release settings", ready: switchesReady,
      detail: switchesReady ? "Both app order settings enabled" : "Both production app order settings must be enabled" },
    { key: "app_otp", label: "Real app OTP provider configured", ready: smsReady,
      detail: smsReady ? "Provider configured; test real OTP sign-in before launch" : "Configure a real SMS provider before app orders" },
    ...webChecks.filter((check) => check.key !== "google" && check.key !== "approval:google_identity"),
    ...appIdentity,
  ];
}

export async function appCheckoutAcceptingOrders(
  run: QueryFunction = query,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  if (!appCustomerOrdersEnabled(env)) return false;
  if (env.NODE_ENV !== "production") return true;
  const checks = await appCheckoutReadiness(run, env);
  return checks.length > 0 && checks.every((check) => check.ready);
}
