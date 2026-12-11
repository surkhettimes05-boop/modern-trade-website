import { FastifyInstance } from "fastify";
import { z } from "zod";
import { PaymentService } from "../services/paymentService.js";
import { PaymentEvidenceService } from "../services/paymentEvidenceService.js";
import { query } from "../database/connection.js";

const paymentService = new PaymentService();
const paymentEvidenceService = new PaymentEvidenceService();

export async function paymentWebhookRoutes(fastify: FastifyInstance) {
  const options = {
    bodyLimit: 256 * 1024,
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
  };

  fastify.post("/payments/webhooks/esewa", options, async (request, reply) => {
    try {
      const result = await paymentService.processWebhook(
        "ESEWA",
        request.body,
        request.headers,
      );
      return reply.status(result.success ? 200 : 401).send(result);
    } catch {
      return reply
        .status(500)
        .send({ error: "Failed to process eSewa webhook" });
    }
  });

  // KPG-2 documents an unsigned browser GET return, not a signed webhook.
  // The authenticated customer's verify route performs the authoritative lookup.
}

export async function paymentRoutes(fastify: FastifyInstance) {
  fastify.get("/payments/summary", async (request) => {
    const { store_id } = z.object({ store_id: z.string().uuid().optional() }).parse(request.query);
    const storeFilter = store_id ? "WHERE store_id = $1" : "";
    const params = store_id ? [store_id] : [];
    const [electronic, cash, discrepancies, pendingReports] = await Promise.all([
      query(`SELECT provider, status, COUNT(*)::int AS count,
             COALESCE(SUM(amount_npr),0)::text AS amount_npr
               FROM payment_intents ${storeFilter}
              GROUP BY provider, status`, params),
      query(`SELECT COUNT(*)::int AS count, COALESCE(SUM(amount),0)::text AS amount_npr
               FROM cod_cash_collections ${storeFilter}`, params),
      query(`SELECT COUNT(*)::int AS count FROM cod_cash_settlements
              ${store_id ? "WHERE store_id = $1 AND status = 'DISCREPANCY'" : "WHERE status = 'DISCREPANCY'"}`, params),
      query(`SELECT COUNT(*)::int AS count FROM payment_reconciliation
              ${store_id ? "WHERE store_id = $1 AND reconciliation_status = 'PENDING_PROVIDER'" : "WHERE reconciliation_status = 'PENDING_PROVIDER'"}`, params),
    ]);
    return { electronic: electronic.rows, cod_collected: cash.rows[0],
      cod_discrepancies: discrepancies.rows[0].count,
      pending_provider_reports: pendingReports.rows[0].count };
  });
  fastify.get("/payments/intents", async (request, reply) => {
    const schema = z.object({
      provider: z.enum(["ESEWA", "KHALTI", "CASH", "CARD", "MOCK_QR"]).optional(),
      status: z.string().optional(),
      store_id: z.string().uuid().optional(),
      search: z.string().trim().max(100).optional(),
      date_from: z.coerce.date().optional(),
      date_to: z.coerce.date().optional(),
      limit: z.coerce.number().min(1).max(200).default(50),
    });
    const filters = schema.parse(request.query);
    const conditions: string[] = [];
    const params: unknown[] = [];
    for (const key of ["provider", "status", "store_id"] as const) {
      if (filters[key]) {
        params.push(filters[key]);
        conditions.push(`${key} = $${params.length}`);
      }
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      conditions.push(`(intent_number ILIKE $${params.length} OR order_reference ILIKE $${params.length} OR provider_transaction_id ILIKE $${params.length})`);
    }
    if (filters.date_from) {
      params.push(filters.date_from);
      conditions.push(`created_at >= $${params.length}`);
    }
    if (filters.date_to) {
      params.push(filters.date_to);
      conditions.push(`created_at < $${params.length}::date + INTERVAL '1 day'`);
    }
    params.push(filters.limit);
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const result = await query(
      `SELECT id, intent_number, provider, order_reference, store_id, customer_id,
              amount_npr, currency, status, provider_transaction_id,
              created_at, completed_at, refunded_at
         FROM payment_intents ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
      params,
    );
    return reply.send(result.rows);
  });

  // Payment: Create payment intent
  fastify.post("/payments/intents", async (request, reply) => {
    const schema = z.object({
      provider: z.enum(["ESEWA", "KHALTI", "CASH", "CARD", "MOCK_QR"]),
      amount_npr: z.number().positive(),
      currency: z.string().optional(),
      order_reference: z.string().optional(),
      customer_id: z.string().uuid().optional(),
      store_id: z.string().uuid(),
      device_id: z.string().optional(),
      idempotency_key: z.string().optional(),
      metadata: z.any().optional(),
    });

    const paymentData = schema.parse(request.body);

    try {
      const intent = await paymentService.createPaymentIntent({
        ...paymentData,
        created_by: (request.user as { id: string }).id,
      });
      return reply.status(201).send(intent);
    } catch {
      return reply
        .status(500)
        .send({ error: "Failed to create payment intent" });
    }
  });

  // Payment: Get payment intent
  fastify.get("/payments/intents/:intentId", async (request, reply) => {
    const schema = z.object({
      intentId: z.string().uuid(),
    });

    const { intentId } = schema.parse(request.params);

    try {
      const intent = await paymentService.verifyPaymentStatus(intentId);
      return reply.send(intent);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Payment intent not found"
      ) {
        return reply.status(404).send({ error: "Payment intent not found" });
      }
      return reply.status(500).send({ error: "Failed to get payment intent" });
    }
  });

  // Payment: Verify payment status
  fastify.post("/payments/intents/:intentId/verify", async (request, reply) => {
    const schema = z.object({
      intentId: z.string().uuid(),
    });

    const { intentId } = schema.parse(request.params);

    try {
      const intent = await paymentService.verifyPaymentStatus(intentId);
      return reply.send(intent);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Payment intent not found"
      ) {
        return reply.status(404).send({ error: "Payment intent not found" });
      }
      return reply
        .status(500)
        .send({ error: "Failed to verify payment status" });
    }
  });

  // Payment evidence: append-only audit trail for an intent.
  fastify.get("/payments/intents/:intentId/evidence", async (request, reply) => {
    const { intentId } = z.object({ intentId: z.string().uuid() }).parse(request.params);
    const evidence = await paymentEvidenceService.listForIntent(intentId);
    return reply.send(evidence);
  });

  // Sandbox only: simulate a provider-confirmed QR payment without credentials.
  // This endpoint cannot run in production and cannot confirm non-MOCK_QR intents.
  fastify.post("/payments/intents/:intentId/mock-confirm", async (request, reply) => {
    const { intentId } = z.object({ intentId: z.string().uuid() }).parse(request.params);
    const body = z.object({
      source_reference: z.string().min(8).max(160),
      amount_npr: z.number().positive(),
    }).parse(request.body);

    try {
      const result = await paymentEvidenceService.confirmMockPayment({
        paymentIntentId: intentId,
        sourceReference: body.source_reference,
        amountNpr: body.amount_npr,
        createdBy: (request.user as { id: string }).id,
      });
      return reply.send(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Mock confirmation failed";
      const status = message === "Payment intent not found" ? 404 : 400;
      return reply.status(status).send({ error: message });
    }
  });

  // Payment: Refund payment
  fastify.post("/payments/intents/:intentId/refund", async (request, reply) => {
    const paramsSchema = z.object({
      intentId: z.string().uuid(),
    });

    const bodySchema = z.object({
      amount_npr: z.number().positive(),
      reason: z.string().trim().min(10).max(500),
      idempotency_key: z.string().uuid(),
    });

    const { intentId } = paramsSchema.parse(request.params);
    const { amount_npr, reason, idempotency_key } = bodySchema.parse(
      request.body,
    );

    try {
      const refund = await paymentService.requestRefund(
        intentId,
        amount_npr,
        reason,
        idempotency_key,
        (request.user as { id: string }).id,
      );
      return reply.status(202).send(refund);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Payment intent not found"
      ) {
        return reply.status(404).send({ error: "Payment intent not found" });
      }
      if (
        error instanceof Error &&
        ["Payment must be completed before refund request",
          "Only full refund requests are supported",
          "A refund request already exists", "IDEMPOTENCY_CONFLICT"].includes(error.message)
      ) {
        return reply.status(400).send({ error: error.message });
      }
      return reply.status(500).send({ error: "Failed to refund payment" });
    }
  });

  // Reconciliation: Daily reconciliation
  fastify.post("/payments/reconcile", async (request, reply) => {
    const schema = z.object({
      date: z.coerce.date(),
      provider: z.enum(["ESEWA", "KHALTI"]),
      store_id: z.string().uuid().optional(),
    });

    const { date, provider, store_id } = schema.parse(request.body);

    try {
      const reconciliation = await paymentService.reconcilePayments(
        date,
        provider,
        store_id,
      );
      return reply.send(reconciliation);
    } catch {
      return reply.status(500).send({ error: "Failed to reconcile payments" });
    }
  });

  // Reconciliation: Get reconciliation history
  fastify.get("/payments/reconciliations", async (request, reply) => {
    const schema = z.object({
      provider: z.enum(["ESEWA", "KHALTI"]).optional(),
      store_id: z.string().uuid().optional(),
      date_from: z.coerce.date().optional(),
      date_to: z.coerce.date().optional(),
      limit: z.coerce.number().optional(),
    });

    const {
      provider,
      store_id,
      date_from,
      date_to,
      limit = 50,
    } = schema.parse(request.query);

    try {
      const conditions: string[] = [];
      const params: any[] = [];
      let paramIndex = 1;

      if (provider) {
        conditions.push(`provider = $${paramIndex}`);
        params.push(provider);
        paramIndex++;
      }

      if (store_id) {
        conditions.push(`store_id = $${paramIndex}`);
        params.push(store_id);
        paramIndex++;
      }

      if (date_from) {
        conditions.push(`reconciliation_date >= $${paramIndex}`);
        params.push(date_from);
        paramIndex++;
      }

      if (date_to) {
        conditions.push(`reconciliation_date <= $${paramIndex}`);
        params.push(date_to);
        paramIndex++;
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      const result = await query(
        `SELECT * FROM payment_reconciliation ${whereClause} ORDER BY reconciliation_date DESC LIMIT $${paramIndex}`,
        [...params, limit],
      );

      return reply.send(result.rows);
    } catch {
      return reply
        .status(500)
        .send({ error: "Failed to get reconciliation history" });
    }
  });

  // Webhook: Get webhook logs
  fastify.get("/payments/webhooks/logs", async (request, reply) => {
    const schema = z.object({
      provider: z.enum(["ESEWA", "KHALTI"]).optional(),
      payment_intent_id: z.string().uuid().optional(),
      limit: z.coerce.number().optional(),
    });

    const {
      provider,
      payment_intent_id,
      limit = 50,
    } = schema.parse(request.query);

    try {
      const conditions: string[] = [];
      const params: any[] = [];
      let paramIndex = 1;

      if (provider) {
        conditions.push(`provider = $${paramIndex}`);
        params.push(provider);
        paramIndex++;
      }

      if (payment_intent_id) {
        conditions.push(`payment_intent_id = $${paramIndex}`);
        params.push(payment_intent_id);
        paramIndex++;
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      const result = await query(
        `SELECT * FROM payment_webhook_logs ${whereClause} ORDER BY received_at DESC LIMIT $${paramIndex}`,
        [...params, limit],
      );

      return reply.send(result.rows);
    } catch {
      return reply.status(500).send({ error: "Failed to get webhook logs" });
    }
  });

  // Refunds: Get refunds
  fastify.get("/payments/refunds", async (request, reply) => {
    const schema = z.object({
      payment_intent_id: z.string().uuid().optional(),
      provider: z.enum(["ESEWA", "KHALTI"]).optional(),
      status: z
        .enum(["REQUESTED", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED"])
        .optional(),
      store_id: z.string().uuid().optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
    });

    const {
      payment_intent_id,
      provider,
      status,
      store_id,
      limit = 50,
    } = schema.parse(request.query);

    try {
      const conditions: string[] = [];
      const params: any[] = [];
      let paramIndex = 1;

      if (payment_intent_id) {
        conditions.push(`pr.payment_intent_id = $${paramIndex}`);
        params.push(payment_intent_id);
        paramIndex++;
      }

      if (provider) {
        conditions.push(`pr.provider = $${paramIndex}`);
        params.push(provider);
        paramIndex++;
      }

      if (status) {
        conditions.push(`pr.status = $${paramIndex}`);
        params.push(status);
        paramIndex++;
      }

      if (store_id) {
        conditions.push(`pi.store_id = $${paramIndex}`);
        params.push(store_id);
        paramIndex++;
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      const result = await query(
        `SELECT pr.id, pr.refund_number, pr.payment_intent_id, pr.provider,
                pr.amount_npr, pr.currency, pr.reason, pr.status, pr.requested_at
           FROM payment_refunds pr JOIN payment_intents pi ON pi.id = pr.payment_intent_id
           ${whereClause} ORDER BY pr.requested_at DESC LIMIT $${paramIndex}`,
        [...params, limit],
      );

      return reply.send(result.rows);
    } catch {
      return reply.status(500).send({ error: "Failed to get refunds" });
    }
  });
}
