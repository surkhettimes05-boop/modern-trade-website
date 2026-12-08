import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  authenticateCustomer,
  customerId,
} from "../middleware/customerAuthentication.js";
import { CheckoutService } from "../services/checkoutService.js";
import { PaymentService } from "../services/paymentService.js";
import { query } from "../database/connection.js";
import {
  CartValidationBodySchema,
  CodCheckoutBodySchema,
} from "../contracts/checkout.js";
import { DeliveryZoneService } from "../services/deliveryZoneService.js";
import { AddressService } from "../services/addressService.js";
import { CartValidationService } from "../services/cartValidationService.js";
import { MemberPricingQuoteError } from "../services/memberPricingQuoteService.js";
import { realCustomerOrdersEnabled, webCustomerOrdersEnabled } from "../config/releaseFeatures.js";
import { deferredFeatureEnabled } from "../config/releaseFeatures.js";
import { webCheckoutAcceptingOrders } from "../services/webCheckoutControlService.js";

const checkout = new CheckoutService();
const deliveryZones = new DeliveryZoneService();
const addresses = new AddressService();
const cartValidation = new CartValidationService();
export async function checkoutRoutes(fastify: FastifyInstance) {
  fastify.addHook("onRequest", authenticateCustomer);
  const approvedReturn = (raw: string | undefined, path: string) => {
    try {
      const url = new URL(raw || "");
      const website = new URL(process.env.CUSTOMER_WEB_URL || "");
      return url.protocol === "https:" && website.protocol === "https:" &&
        url.origin === website.origin && url.pathname === path &&
        !url.search && !url.hash;
    } catch { return false; }
  };
  const approvedWebsite = (raw: string | undefined) => {
    try {
      const url = new URL(raw || "");
      const website = new URL(process.env.CUSTOMER_WEB_URL || "");
      return url.protocol === "https:" && url.origin === website.origin &&
        url.pathname === website.pathname && !url.search && !url.hash;
    } catch { return false; }
  };
  const onlineAvailable = (provider: string) =>
    (provider === "ESEWA" || provider === "KHALTI") &&
    deferredFeatureEnabled("ENABLE_ELECTRONIC_PAYMENTS") &&
    (provider === "ESEWA"
      ? Boolean(process.env.ESEWA_MERCHANT_CODE && process.env.ESEWA_SECRET_KEY &&
          approvedReturn(process.env.ESEWA_SUCCESS_URL, "/payment/esewa/success") &&
          approvedReturn(process.env.ESEWA_FAILURE_URL, "/payment/esewa/failure"))
      : Boolean(process.env.KHALTI_SECRET_KEY && process.env.KHALTI_PUBLIC_KEY &&
          approvedReturn(process.env.KHALTI_RETURN_URL, "/payment/khalti/success") &&
          approvedWebsite(process.env.KHALTI_WEBSITE_URL)));
  const safePayment = (intent: any) => intent ? ({
    id: intent.id, intent_number: intent.intent_number, provider: intent.provider,
    amount_npr: intent.amount_npr, currency: intent.currency,
    status: intent.status, provider_payment_url: intent.provider_payment_url,
    form: intent.provider === "ESEWA" ? intent.provider_metadata?.form || null : null,
    created_at: intent.created_at, expires_at: intent.expires_at,
  }) : null;
  fastify.get("/checkout/payment-options", async () => ({
    methods: ["COD", ...(["ESEWA", "KHALTI"] as const).filter(onlineAvailable)],
    sandbox: process.env.NODE_ENV !== "production",
  }));

  async function ownedPayment(orderId: string, ownerId: string) {
    const order = await query(
      "SELECT id, customer_id, store_id, order_number, total_amount, currency, payment_method, payment_status, status FROM web_orders WHERE id = $1 AND customer_id = $2",
      [orderId, ownerId],
    );
    if (!order.rows[0]) return null;
    const intent = await query(
      `SELECT * FROM payment_intents WHERE order_reference = $1
        ORDER BY created_at DESC LIMIT 1`, [orderId],
    );
    return { order: order.rows[0], intent: intent.rows[0] || null };
  }
  fastify.get("/customer/orders/:orderId/payment", async (request, reply) => {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(request.params);
    const payment = await ownedPayment(orderId, customerId(request));
    if (!payment) return reply.status(404).send({ error: "Order not found" });
    return { order: payment.order, payment: safePayment(payment.intent) };
  });
  fastify.post("/customer/orders/:orderId/payment/verify", {
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    if (!deferredFeatureEnabled("ENABLE_ELECTRONIC_PAYMENTS")) {
      return reply.status(503).send({ error: "Electronic payments are disabled" });
    }
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(request.params);
    const payment = await ownedPayment(orderId, customerId(request));
    if (!payment) return reply.status(404).send({ error: "Order not found" });
    if (!payment.intent) return reply.status(404).send({ error: "Payment attempt not found" });
    if (payment.order.payment_method === "COD") return reply.status(409).send({ error: "COD has no provider verification" });
    try {
      const verified = await new PaymentService().verifyPaymentStatus(payment.intent.id);
      const current = await ownedPayment(orderId, customerId(request));
      return { order: current?.order, payment: safePayment(verified) };
    } catch {
      return reply.status(503).send({ error: "Provider verification is unavailable. Check again before retrying." });
    }
  });
  fastify.post("/customer/orders/:orderId/payment/retry", {
    config: { rateLimit: { max: 3, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    if (!deferredFeatureEnabled("ENABLE_ELECTRONIC_PAYMENTS")) {
      return reply.status(503).send({ error: "Electronic payments are disabled" });
    }
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(request.params);
    const payment = await ownedPayment(orderId, customerId(request));
    if (!payment) return reply.status(404).send({ error: "Order not found" });
    const order = payment.order;
    if (!onlineAvailable(order.payment_method) || order.payment_status !== "PENDING" ||
        order.status !== "PENDING_PAYMENT") {
      return reply.status(409).send({ error: "Order is not eligible for payment retry" });
    }
    if (payment.intent && ["PROCESSING", "PENDING", "COMPLETED", "REFUNDED"].includes(payment.intent.status)) {
      return { order, payment: safePayment(payment.intent) };
    }
    const reservations = await query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'ACTIVE' AND expires_at > NOW())::int AS active
         FROM stock_reservations WHERE order_id = $1`, [orderId],
    );
    if (!reservations.rows[0].total ||
        reservations.rows[0].total !== reservations.rows[0].active) {
      return reply.status(409).send({ error: "Stock reservation expired. Contact support before retrying payment." });
    }
    try {
      const intent = await new PaymentService().createPaymentIntent({
        provider: order.payment_method, amount_npr: Number(order.total_amount),
        order_reference: order.id, customer_id: order.customer_id,
        store_id: order.store_id, idempotency_key: `retry:${order.id}:${randomUUID()}`,
        created_by: order.customer_id,
      });
      return { order, payment: safePayment(intent) };
    } catch {
      const current = await ownedPayment(orderId, customerId(request));
      return reply.status(202).send({ order, payment: safePayment(current?.intent),
        message: "Payment initiation needs review. Check its status before retrying." });
    }
  });
  fastify.post("/checkout/cart/validate", async (request, reply) => {
    const body = CartValidationBodySchema.parse(request.body);
    if (new Set(body.items.map((item) => item.product_id)).size !== body.items.length) {
      return reply.status(400).send({ error: "Duplicate cart products" });
    }
    return reply.send(
      await cartValidation.validate({
        customerId: customerId(request),
        addressId: body.address_id,
        items: body.items,
      }),
    );
  });
  fastify.get("/checkout/order-attempt/:idempotencyKey", async (request, reply) => {
    const { idempotencyKey } = z
      .object({ idempotencyKey: z.string().min(8).max(100) })
      .parse(request.params);
    const order = await checkout.getOrderAttempt(
      customerId(request),
      idempotencyKey,
    );
    return reply.send(order ? { status: "RECEIVED", order } : { status: "NOT_FOUND" });
  });
  fastify.get("/customer/orders", async (request) => {
    const { limit, offset } = z
      .object({
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).max(100_000).default(0),
      })
      .strict()
      .parse(request.query);
    const result = await (
      await import("../database/connection.js")
    ).query(
      `SELECT wo.*,
              COALESCE(items.item_count, 0)::integer AS item_count
         FROM web_orders wo
         LEFT JOIN LATERAL (
           SELECT SUM(quantity) AS item_count
             FROM web_order_items
            WHERE order_id = wo.id
         ) items ON TRUE
        WHERE wo.customer_id = $1
        ORDER BY wo.order_date DESC
        LIMIT $2 OFFSET $3`,
      [customerId(request), limit, offset],
    );
    return result.rows;
  });
  fastify.get("/customer/orders/:orderId", async (request, reply) => {
    const { orderId } = z
      .object({ orderId: z.string().uuid() })
      .parse(request.params);
    const db = await import("../database/connection.js");
    const order = await db.query(
      "SELECT * FROM web_orders WHERE id = $1 AND customer_id = $2",
      [orderId, customerId(request)],
    );
    if (!order.rows[0])
      return reply.status(404).send({ error: "Order not found" });
    const items = await db.query(
      "SELECT * FROM web_order_items WHERE order_id = $1 ORDER BY created_at",
      [orderId],
    );
    const events = await db.query(
      "SELECT * FROM order_events WHERE order_id = $1 ORDER BY created_at",
      [orderId],
    );
    return { ...order.rows[0], items: items.rows, events: events.rows };
  });
  fastify.post("/customer/orders/:orderId/cancel", async (request, reply) => {
    const { orderId } = z
      .object({ orderId: z.string().uuid() })
      .parse(request.params);
    const { reason } = z
      .object({ reason: z.string().trim().min(1).max(500).optional() })
      .strict()
      .parse(request.body || {});
    try {
      return await checkout.cancelCustomerOrder(
        orderId,
        customerId(request),
        reason || "Cancelled by customer",
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Order cannot be cancelled"
      ) {
        return reply.status(400).send({ error: error.message });
      }
      request.log.error({ error }, "Customer order cancellation failed");
      return reply.status(500).send({ error: "Failed to cancel order" });
    }
  });

  fastify.post("/checkout/serviceability", async (request, reply) => {
    const body = z
      .object({
        address_id: z.string().uuid(),
        order_value: z.coerce.number().nonnegative().default(0),
      })
      .strict()
      .parse(request.body);
    const address = await addresses.getAddress(
      body.address_id,
      customerId(request),
    );
    if (!address) {
      return reply.status(404).send({ error: "Address not found" });
    }
    if (!address.municipality_id || !address.ward_id) {
      return reply.send({
        serviceable: false,
        fulfillment_store_id: null,
        delivery_fee: null,
        estimated_delivery_hours: null,
        reason: "ADDRESS_MISSING_MUNICIPALITY_OR_WARD",
      });
    }

    const geography = await (
      await import("../database/connection.js")
    ).query(
      `SELECT 1
         FROM nepal_wards
        WHERE id = $1 AND municipality_id = $2`,
      [address.ward_id, address.municipality_id],
    );
    if (!geography.rows[0]) {
      return reply.send({
        serviceable: false,
        fulfillment_store_id: null,
        delivery_fee: null,
        estimated_delivery_hours: null,
        reason: "INVALID_ADDRESS_GEOGRAPHY",
      });
    }

    const assignment = await deliveryZones.resolveFulfillmentStore({
      municipality_id: address.municipality_id,
      ward_id: address.ward_id,
      order_value: body.order_value,
    });
    return reply.send({
      serviceable: assignment.serviceable,
      fulfillment_store_id: assignment.fulfillment_store_id,
      delivery_fee: assignment.delivery_fee,
      estimated_delivery_hours: assignment.estimated_delivery_hours,
      reason: assignment.reason,
    });
  });
  fastify.get("/checkout/service-areas", async (request) => {
    const { store_id } = z
      .object({ store_id: z.string().uuid() })
      .strict()
      .parse(request.query);
    const db = await import("../database/connection.js");
    const result = await db.query(
      `WITH active_zones AS (
         SELECT included_municipalities, included_wards
           FROM delivery_zones
          WHERE store_id = $1
            AND is_active = TRUE
            AND (effective_date IS NULL OR effective_date <= CURRENT_DATE)
            AND (expiry_date IS NULL OR expiry_date >= CURRENT_DATE)
       )
       SELECT m.id,
              m.name_en,
              COALESCE(
                json_agg(
                  DISTINCT jsonb_build_object(
                    'id', w.id,
                    'ward_number', w.ward_number,
                    'name_en', w.name_en
                  )
                ) FILTER (WHERE w.id IS NOT NULL),
                '[]'::json
              ) AS wards
         FROM nepal_municipalities m
         JOIN nepal_wards w ON w.municipality_id = m.id
        WHERE EXISTS (
          SELECT 1
            FROM active_zones z
           WHERE (
             m.id = ANY(COALESCE(z.included_municipalities, ARRAY[]::integer[]))
             OR w.id = ANY(COALESCE(z.included_wards, ARRAY[]::integer[]))
           )
             AND (
               COALESCE(cardinality(z.included_wards), 0) = 0
               OR w.id = ANY(z.included_wards)
             )
        )
        GROUP BY m.id, m.name_en
        ORDER BY m.name_en`,
      [store_id],
    );
    return result.rows;
  });

  fastify.post("/checkout/delivery-quote", async (request, reply) => {
    const body = z
      .object({
        store_id: z.string().uuid(),
        municipality_id: z.coerce.number().int().positive(),
        ward_id: z.coerce.number().int().positive(),
        order_value: z.coerce.number().nonnegative(),
      })
      .strict()
      .parse(request.body);
    const quote = await deliveryZones.getDeliveryQuote({
      store_id: body.store_id,
      municipality_id: body.municipality_id,
      ward_id: body.ward_id,
      order_value: body.order_value,
    });
    return reply.status(quote.serviceable ? 200 : 400).send(quote);
  });

  const createCodCheckout = (channel: "WEB" | "APP", provider: "COD" | "ESEWA" | "KHALTI" = "COD") =>
    async (request: FastifyRequest, reply: FastifyReply) => {
    let ordersEnabled = channel === "APP" ? realCustomerOrdersEnabled() : true;
    if (channel === "WEB") {
      try {
        ordersEnabled = webCustomerOrdersEnabled(await webCheckoutAcceptingOrders());
      } catch {
        ordersEnabled = webCustomerOrdersEnabled(false);
      }
    }
    if (!ordersEnabled) {
      return reply.status(503).send({
        error: "Customer orders are disabled until production verification is complete.",
        code: "CUSTOMER_ORDERS_DISABLED",
      });
    }
    if (provider !== "COD" && !onlineAvailable(provider)) {
      return reply.status(503).send({ error: "Electronic payments are unavailable", code: "PAYMENTS_DISABLED" });
    }
    const body = CodCheckoutBodySchema.parse(request.body);
    try {
      const input = {
          ...body,
          customerId: customerId(request),
          storeId: body.store_id,
          addressId:
            body.delivery_type === "DELIVERY" ? body.address_id : undefined,
          cartId: body.cart_id,
          idempotencyKey: body.idempotency_key,
          signedQuoteToken: body.signed_quote_token,
          channel,
          deliveryType: body.delivery_type,
          shippingName: body.shipping_name,
          shippingPhone: body.shipping_phone,
          shippingAddress:
            body.delivery_type === "DELIVERY"
              ? body.shipping_address
              : undefined,
          shippingMunicipalityId:
            body.delivery_type === "DELIVERY"
              ? body.shipping_municipality_id
              : undefined,
          shippingWardId:
            body.delivery_type === "DELIVERY"
              ? body.shipping_ward_id
              : undefined,
          shippingPostalCode:
            body.delivery_type === "DELIVERY"
              ? body.shipping_postal_code
              : undefined,
          shippingCountry:
            body.delivery_type === "DELIVERY"
              ? body.shipping_country
              : undefined,
        };
      const order = provider === "COD"
        ? await checkout.createCodOrder(input)
        : await checkout.createElectronicOrder(input, provider);
      if (provider === "COD") return reply.status(201).send(order);
      try {
        const intent = await new PaymentService().createPaymentIntent({
          provider, amount_npr: Number(order.total_amount),
          order_reference: order.id, customer_id: customerId(request),
          store_id: order.store_id, idempotency_key: `checkout:${order.id}:${provider}`,
          created_by: customerId(request),
        });
        return reply.status(201).send({ order, payment: safePayment(intent) });
      } catch {
        const current = await ownedPayment(order.id, customerId(request));
        return reply.status(202).send({ order, payment: safePayment(current?.intent),
          message: "Order saved; payment initiation needs review." });
      }
    } catch (error) {
      if (error instanceof MemberPricingQuoteError) {
        return reply.status(error.statusCode).send({
          error: error.message,
          code: error.code,
        });
      }
      const message =
        error instanceof Error ? error.message : "Checkout failed";
      if (message === "IDEMPOTENCY_CONFLICT") {
        return reply.status(409).send({
          error: "IDEMPOTENCY_CONFLICT",
          code: "IDEMPOTENCY_CONFLICT",
        });
      }
      const clientError =
        message.includes("stock") ||
        message.includes("Cart") ||
        message.includes("Price") ||
        message.includes("store") ||
        message.includes("delivery") ||
        message.includes("municipality") ||
        message.includes("Address") ||
        message.includes("Khalti requires");
      if (!clientError) request.log.error({ error }, "COD checkout failed");
      return reply
        .status(clientError ? 409 : 500)
        .send({ error: clientError ? message : "Checkout failed" });
    }
  };

  fastify.post("/checkout/cod", createCodCheckout("WEB"));
  fastify.post("/app/checkout/cod", createCodCheckout("APP"));
  fastify.post("/checkout/esewa", createCodCheckout("WEB", "ESEWA"));
  fastify.post("/checkout/khalti", createCodCheckout("WEB", "KHALTI"));
  fastify.post("/app/checkout/esewa", createCodCheckout("APP", "ESEWA"));
  fastify.post("/app/checkout/khalti", createCodCheckout("APP", "KHALTI"));
}
