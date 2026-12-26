import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  authenticateCustomer,
  customerId,
} from "../middleware/customerAuthentication.js";
import { CheckoutService } from "../services/checkoutService.js";
import {
  CartValidationBodySchema,
  CodCheckoutBodySchema,
} from "../contracts/checkout.js";
import { DeliveryZoneService } from "../services/deliveryZoneService.js";
import { AddressService } from "../services/addressService.js";
import { CartValidationService } from "../services/cartValidationService.js";
import { MemberPricingQuoteError } from "../services/memberPricingQuoteService.js";
import { realCustomerOrdersEnabled, webCustomerOrdersEnabled } from "../config/releaseFeatures.js";
import { webCheckoutAcceptingOrders } from "../services/webCheckoutControlService.js";

const checkout = new CheckoutService();
const deliveryZones = new DeliveryZoneService();
const addresses = new AddressService();
const cartValidation = new CartValidationService();
export async function checkoutRoutes(fastify: FastifyInstance) {
  fastify.addHook("onRequest", authenticateCustomer);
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
      `SELECT wo.*, EXISTS(SELECT 1 FROM web_order_feedback WHERE order_id = wo.id) AS feedback_submitted
       FROM web_orders wo WHERE wo.id = $1 AND wo.customer_id = $2`,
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
  fastify.post("/customer/orders/:orderId/feedback", async (request, reply) => {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(request.params);
    const answer = z.string().trim().max(500).default("");
    const { motivation, hesitation } = z.object({
      motivation: answer,
      hesitation: answer,
    }).strict().refine((data) => data.motivation || data.hesitation).parse(request.body);
    const db = await import("../database/connection.js");
    const result = await db.query(
      `INSERT INTO web_order_feedback (order_id, motivation, hesitation)
       SELECT id, $3, $4 FROM web_orders
       WHERE id = $1 AND customer_id = $2 AND status NOT IN ('CANCELLED','FAILED','REFUNDED')
         AND payment_status NOT IN ('REFUNDED','FAILED')
       ON CONFLICT (order_id) DO NOTHING RETURNING order_id`,
      [orderId, customerId(request), motivation, hesitation],
    );
    if (!result.rowCount) return reply.status(409).send({ error: "Feedback is closed or already submitted." });
    return { submitted: true };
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
    return deliveryZones.getServiceAreas(store_id);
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

  const createCodCheckout = (channel: "WEB" | "APP") =>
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
    const body = CodCheckoutBodySchema.parse(request.body);
    try {
      return reply.status(201).send(
        await checkout.createCodOrder({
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
        }),
      );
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
        message.includes("Address");
      if (!clientError) request.log.error({ error }, "COD checkout failed");
      return reply
        .status(clientError ? 409 : 500)
        .send({ error: clientError ? message : "Checkout failed" });
    }
  };

  fastify.post("/checkout/cod", createCodCheckout("WEB"));
  fastify.post("/app/checkout/cod", createCodCheckout("APP"));
}
