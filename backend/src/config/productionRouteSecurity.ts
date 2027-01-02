export type ProductionRouteBoundary =
  | "PUBLIC_READ_ONLY"
  | "PUBLIC_VALIDATED_MUTATION"
  | "CUSTOMER_SESSION"
  | "STAFF_SESSION"
  | "PRIVILEGED_STAFF_MFA"
  | "SIGNED_WEBHOOK"
  | "SERVICE_TO_SERVICE_AUTH"
  | "MIXED_EXPLICIT";

/**
 * Every Fastify plugin registered by app.ts must appear here. The matching
 * test fails when a new production plugin is registered without an explicit
 * security-boundary review.
 */
export const PRODUCTION_ROUTE_SECURITY: Readonly<Record<string, ProductionRouteBoundary>> = {
  healthRoutes: "PUBLIC_READ_ONLY",
  landingRoutes: "PUBLIC_READ_ONLY",
  publicRoutes: "PUBLIC_VALIDATED_MUTATION",
  publicCampaignRoutes: "PUBLIC_READ_ONLY",
  authRoutes: "MIXED_EXPLICIT",
  shoppingCartRoutes: "CUSTOMER_SESSION",
  checkoutRoutes: "CUSTOMER_SESSION",
  addressRoutes: "MIXED_EXPLICIT",
  customerSupportRoutes: "CUSTOMER_SESSION",
  loyaltyMvpRoutes: "MIXED_EXPLICIT",
  // Public login and opaque Story lookup. Studio requires global admin MFA.
  founderCards: "MIXED_EXPLICIT",
  membershipRoutes: "MIXED_EXPLICIT",
  customerMemberPricingRoutes: "CUSTOMER_SESSION",
  memberPricingServiceRoutes: "SERVICE_TO_SERVICE_AUTH",
  creatorAttributionRoutes: "MIXED_EXPLICIT",
  creatorPortalRoutes: "MIXED_EXPLICIT",
  paymentWebhookRoutes: "SIGNED_WEBHOOK",
  operationsAuthRoutes: "MIXED_EXPLICIT",
  protectedOperations: "STAFF_SESSION",
  webOrderRoutes: "STAFF_SESSION",
  privilegedAdministration: "PRIVILEGED_STAFF_MFA",
};
