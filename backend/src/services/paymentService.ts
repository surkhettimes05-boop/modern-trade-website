import { getPool, query } from "../database/connection.js";
import crypto from "crypto";
import { MARKET } from "../config/market.js";
import { assertKhaltiHostedUrl, assertSandboxEndpoint, esewaStatus, khaltiStatus, nprToPaisa } from "./paymentProviderContracts.js";

interface PaymentIntent {
  id: string;
  intent_number: string;
  provider: string;
  amount_npr: number;
  currency: string;
  status: string;
  order_reference: string;
  customer_id: string;
  store_id: string;
  device_id: string;
  provider_transaction_id: string;
  provider_payment_url: string;
  provider_metadata: any;
  created_at: Date;
  expires_at: Date;
  completed_at: Date;
  cancelled_at: Date;
  refunded_at: Date;
  idempotency_key: string;
  signature: string;
  metadata: any;
}

export class PaymentService {
  private readonly ESEWA_MERCHANT_CODE = process.env.ESEWA_MERCHANT_CODE;
  private readonly ESEWA_SECRET_KEY = process.env.ESEWA_SECRET_KEY;
  private readonly ESEWA_API_URL =
    process.env.ESEWA_API_URL || "https://rc-epay.esewa.com.np";
  private readonly ESEWA_STATUS_URL =
    process.env.ESEWA_STATUS_URL || "https://rc.esewa.com.np";
  private readonly APP_URL = process.env.APP_URL;
  private readonly ESEWA_SUCCESS_URL = process.env.ESEWA_SUCCESS_URL;
  private readonly ESEWA_FAILURE_URL = process.env.ESEWA_FAILURE_URL;
  private readonly KHALTI_SECRET_KEY = process.env.KHALTI_SECRET_KEY;
  private readonly KHALTI_PUBLIC_KEY = process.env.KHALTI_PUBLIC_KEY;
  private readonly KHALTI_API_URL =
    process.env.KHALTI_API_URL || "https://dev.khalti.com/api/v2";
  private readonly KHALTI_RETURN_URL = process.env.KHALTI_RETURN_URL;
  private readonly KHALTI_WEBSITE_URL = process.env.KHALTI_WEBSITE_URL;

  /**
   * Create payment intent
   */
  async createPaymentIntent(paymentData: {
    provider: "ESEWA" | "KHALTI" | "CASH" | "CARD" | "MOCK_QR";
    amount_npr: number;
    currency?: string;
    order_reference?: string;
    customer_id?: string;
    store_id: string;
    device_id?: string;
    idempotency_key?: string;
    metadata?: any;
    created_by?: string;
  }): Promise<PaymentIntent> {
    const amountPaisa = nprToPaisa(paymentData.amount_npr);
    if (paymentData.provider === "KHALTI" && amountPaisa < 1_000) {
      throw new Error("Khalti requires a minimum payment of NPR 10");
    }
    if (amountPaisa > 100_000_000) {
      throw new Error("Amount exceeds maximum limit");
    }
    if (paymentData.currency && paymentData.currency !== MARKET.currencyCode) {
      throw new Error(`Only ${MARKET.currencyCode} currency is supported`);
    }
    this.assertProviderAvailable(paymentData.provider);
    if (paymentData.provider === "ESEWA" || paymentData.provider === "KHALTI") {
      if (!paymentData.order_reference) {
        throw new Error("Electronic payment requires an order reference");
      }
      const order = await query(
        `SELECT id, store_id, customer_id, total_amount, currency,
                payment_method, payment_status, status
           FROM web_orders
          WHERE id::text = $1 OR order_number = $1`,
        [paymentData.order_reference],
      );
      const canonical = order.rows[0];
      if (!canonical || canonical.store_id !== paymentData.store_id ||
          canonical.payment_method !== paymentData.provider ||
          canonical.payment_status !== "PENDING" ||
          canonical.currency !== MARKET.currencyCode ||
          ["CANCELLED", "FAILED"].includes(canonical.status) ||
          (paymentData.customer_id && canonical.customer_id !== paymentData.customer_id) ||
          nprToPaisa(canonical.total_amount) !== amountPaisa) {
        throw new Error("Payment does not match an eligible authoritative order");
      }
      paymentData.order_reference = canonical.id;
    }
    // Check idempotency
    if (paymentData.idempotency_key) {
      const existing = await query(
        "SELECT * FROM payment_intents WHERE idempotency_key = $1",
        [paymentData.idempotency_key],
      );
      if (existing.rows.length > 0) {
        const prior = existing.rows[0];
        if (prior.provider !== paymentData.provider ||
            nprToPaisa(prior.amount_npr) !== amountPaisa ||
            prior.store_id !== paymentData.store_id ||
            (prior.order_reference || null) !== (paymentData.order_reference || null) ||
            (prior.customer_id || null) !== (paymentData.customer_id || null)) {
          throw new Error("IDEMPOTENCY_CONFLICT");
        }
        return prior;
      }
    }

    if (paymentData.provider === "ESEWA" || paymentData.provider === "KHALTI") {
      return this.createElectronicIntent(paymentData, amountPaisa);
    }

    const intentNumber = await this.generateIntentNumber();
    const signature = this.calculatePaymentSignature(
      intentNumber,
      paymentData.amount_npr,
      paymentData.provider,
    );

    let providerPaymentUrl: string | null = null;
    let providerMetadata: any = {};

    if (paymentData.provider === "MOCK_QR") {
      providerMetadata = {
        sandbox: true,
        qr_payload: `pasalho://pay?intent=${encodeURIComponent(intentNumber)}&amount=${paymentData.amount_npr}&currency=${MARKET.currencyCode}`,
      };
    }

    const result = await query(
      `INSERT INTO payment_intents (
        intent_id, intent_number, provider, amount, amount_npr,
        payment_method, currency, status,
        order_reference, customer_id, store_id, device_id,
        provider_payment_url, provider_metadata, signature,
        idempotency_key, metadata, created_by
      ) VALUES ($1, $1, $2, $3, $3, $2, $4, $5, $6, $7, $8,
                $9, $10, $11, $12, $13, $14, $15)
      RETURNING *`,
      [
        intentNumber,
        paymentData.provider,
        paymentData.amount_npr,
        paymentData.currency || MARKET.currencyCode,
        "CREATED",
        paymentData.order_reference || null,
        paymentData.customer_id || null,
        paymentData.store_id,
        paymentData.device_id || null,
        providerPaymentUrl,
        JSON.stringify(providerMetadata),
        signature,
        paymentData.idempotency_key || null,
        JSON.stringify(paymentData.metadata || {}),
        paymentData.created_by || "system",
      ],
    );

    return result.rows[0];
  }

  private async createElectronicIntent(
    paymentData: {
      provider: "ESEWA" | "KHALTI" | "CASH" | "CARD" | "MOCK_QR";
      amount_npr: number;
      currency?: string;
      order_reference?: string;
      customer_id?: string;
      store_id: string;
      device_id?: string;
      idempotency_key?: string;
      metadata?: any;
      created_by?: string;
    },
    amountPaisa: number,
  ): Promise<PaymentIntent> {
    const orderId = paymentData.order_reference;
    if (!orderId) throw new Error("Electronic payment requires an order reference");
    const client = await getPool().connect();
    let reserved: PaymentIntent;
    try {
      await client.query("BEGIN");
      // Serialize all processes attempting to charge the same canonical order.
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`payment:${orderId}`]);
      const order = await client.query(
        `SELECT id, store_id, customer_id, total_amount, currency,
                payment_method, payment_status, status
           FROM web_orders WHERE id = $1 FOR UPDATE`,
        [orderId],
      );
      const canonical = order.rows[0];
      if (!canonical || canonical.store_id !== paymentData.store_id ||
          canonical.customer_id !== paymentData.customer_id ||
          canonical.payment_method !== paymentData.provider ||
          canonical.payment_status !== "PENDING" ||
          canonical.currency !== MARKET.currencyCode ||
          ["CANCELLED", "FAILED"].includes(canonical.status) ||
          nprToPaisa(canonical.total_amount) !== amountPaisa) {
        throw new Error("Payment does not match an eligible authoritative order");
      }
      const active = await client.query(
        `SELECT * FROM payment_intents
          WHERE order_reference = $1 AND provider = $2
            AND status IN ('CREATED','PROCESSING','PENDING','COMPLETED','REFUNDED')
          ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [orderId, paymentData.provider],
      );
      if (active.rows[0]) {
        await client.query("COMMIT");
        return active.rows[0];
      }
      const generated = await client.query("SELECT generate_payment_intent_number() AS number");
      const intentNumber = generated.rows[0].number;
      const signature = this.calculatePaymentSignature(
        intentNumber, paymentData.amount_npr, paymentData.provider,
      );
      const inserted = await client.query(
        `INSERT INTO payment_intents (
           intent_id, intent_number, provider, amount, amount_npr,
           payment_method, currency, status, order_id, order_reference,
           customer_id, store_id, device_id,
           provider_metadata, signature, idempotency_key, metadata,
           created_by, expires_at
         ) VALUES ($1,$1,$2,$3,$3,$2,$4,'PROCESSING',$5::uuid,$5::text,$6,$7,$8,'{}'::jsonb,
                   $9,$10,$11,$12,NOW() + INTERVAL '60 minutes')
         RETURNING *`,
        [intentNumber, paymentData.provider, paymentData.amount_npr,
         MARKET.currencyCode, orderId, paymentData.customer_id,
         paymentData.store_id, paymentData.device_id || null, signature,
         paymentData.idempotency_key || null,
         JSON.stringify(paymentData.metadata || {}),
         paymentData.created_by || "system"],
      );
      reserved = inserted.rows[0];
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    try {
      const initiated = paymentData.provider === "ESEWA"
        ? await this.initiateEsewaPayment(reserved.intent_number, paymentData.amount_npr)
        : await this.initiateKhaltiPayment(reserved.intent_number, paymentData.amount_npr, paymentData.metadata);
      const updated = await query(
        `UPDATE payment_intents
            SET status = 'PENDING', provider_payment_url = $2,
                provider_metadata = $3::jsonb, updated_at = NOW()
          WHERE id = $1 AND status = 'PROCESSING' RETURNING *`,
        [reserved.id, initiated.paymentUrl, JSON.stringify(initiated.metadata)],
      );
      if (!updated.rows[0]) throw new Error("Payment attempt changed during initiation");
      return updated.rows[0];
    } catch (error) {
      // A provider may have accepted a timed-out request. Keep PROCESSING so
      // a retry cannot make a second charge without manual reconciliation.
      throw error;
    }
  }

  /**
   * Process webhook from payment provider
   */
  async processWebhook(
    provider: "ESEWA" | "KHALTI",
    webhookData: any,
    headers: any,
  ): Promise<{ success: boolean; message: string }> {
    const webhookId = this.extractWebhookId(provider, webhookData);
    const eventType = this.extractEventType(provider, webhookData);
    const providerTransactionId = this.extractProviderTransactionId(
      provider,
      webhookData,
    );
    if (!webhookId || !providerTransactionId) {
      return { success: false, message: "Missing provider transaction ID" };
    }

    // Authenticate before reserving the replay key. An attacker must not be
    // able to consume a valid provider event ID with an unsigned request.
    const signatureProvided = this.extractSignature(headers, webhookData);
    const signatureCalculated = this.calculateWebhookSignature(
      provider,
      webhookData,
    );
    const signatureValid =
      Boolean(signatureProvided) &&
      this.safeEqual(signatureProvided, signatureCalculated);
    if (!signatureValid) {
      return { success: false, message: "Invalid signature" };
    }

    const duplicateCheck = await query(
      "SELECT id, processing_status FROM payment_webhook_logs WHERE provider = $1 AND webhook_id = $2",
      [provider, webhookId],
    );
    const prior = duplicateCheck.rows[0];
    if (prior?.processing_status === "PROCESSED") {
      return { success: true, message: "Duplicate webhook ignored" };
    }
    if (prior && prior.processing_status !== "FAILED") {
      return { success: false, message: "Webhook is already processing" };
    }

    const safeRequestHeaders = {
      "content-type": headers?.["content-type"] || null,
      "user-agent": headers?.["user-agent"] || null,
    };
    const safeRequestBody = {
      webhook_id: webhookId,
      event_type: eventType,
      provider_transaction_id: providerTransactionId,
    };

    // Failed verified callbacks may retry after an outage. Claim the row
    // atomically so concurrent retry requests cannot both process it.
    const logResult = prior ? await query(
      `UPDATE payment_webhook_logs
          SET processing_status = 'PENDING', processing_error = NULL
        WHERE id = $1 AND processing_status = 'FAILED' RETURNING id`,
      [prior.id],
    ) : await query(
      `INSERT INTO payment_webhook_logs (
        provider, webhook_id, event_type, provider_transaction_id,
        request_headers, request_body, signature_provided, signature_calculated,
        signature_valid, is_duplicate, original_webhook_id, processing_status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (provider, webhook_id) DO NOTHING
      RETURNING id`,
      [
        provider,
        webhookId,
        eventType,
        providerTransactionId,
        JSON.stringify(safeRequestHeaders),
        JSON.stringify(safeRequestBody),
        null,
        null,
        true,
        false,
        null,
        "PENDING",
      ],
    );

    if (!logResult.rows[0]) {
      return { success: false, message: "Webhook is already processing" };
    }
    const webhookLogId = logResult.rows[0].id;

    // Process webhook based on provider
    try {
      if (provider === "ESEWA") {
        await this.processEsewaWebhook(webhookData, webhookLogId);
      } else if (provider === "KHALTI") {
        await this.processKhaltiWebhook(webhookData, webhookLogId);
      }

      await query(
        `UPDATE payment_webhook_logs
         SET processing_status = 'PROCESSED', processed_at = NOW()
         WHERE id = $1`,
        [webhookLogId],
      );

      return { success: true, message: "Webhook processed successfully" };
    } catch (error) {
      await query(
        `UPDATE payment_webhook_logs
         SET processing_status = 'FAILED', processing_error = $1, processed_at = NOW()
         WHERE id = $2`,
        [
          error instanceof Error ? error.message : "Unknown error",
          webhookLogId,
        ],
      );
      return {
        success: false,
        message: error instanceof Error ? error.message : "Processing failed",
      };
    }
  }

  /**
   * Verify payment status with provider
   */
  async verifyPaymentStatus(intentId: string): Promise<PaymentIntent> {
    const intent = await query("SELECT * FROM payment_intents WHERE id = $1", [
      intentId,
    ]);

    if (intent.rows.length === 0) {
      throw new Error("Payment intent not found");
    }

    const paymentIntent = intent.rows[0];
    if (!["ESEWA", "KHALTI"].includes(paymentIntent.provider)) {
      return paymentIntent;
    }

    if (paymentIntent.provider === "ESEWA") {
      const verified = await this.verifyEsewaStatus(paymentIntent);
      await this.updatePaymentStatus(intentId, verified.status, verified.reference);
    } else if (paymentIntent.provider === "KHALTI") {
      const verified = await this.verifyKhaltiStatus(paymentIntent);
      await this.updatePaymentStatus(intentId, verified.status, verified.reference);
    }

    const updated = await query("SELECT * FROM payment_intents WHERE id = $1", [
      intentId,
    ]);
    return updated.rows[0];
  }

  /**
   * Refund payment
   */
  async requestRefund(
    intentId: string,
    amountNpr: number,
    reason: string,
    idempotencyKey: string,
    createdBy: string,
  ): Promise<{ refund_number: string; status: "REQUESTED" }> {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Electronic refund requests are disabled in production");
    }
    const amountPaisa = nprToPaisa(amountNpr);
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const intentResult = await client.query(
        "SELECT * FROM payment_intents WHERE id = $1 FOR UPDATE", [intentId],
      );
      const intent = intentResult.rows[0];
      if (!intent) throw new Error("Payment intent not found");
      if (intent.status !== "COMPLETED" || !["ESEWA", "KHALTI"].includes(intent.provider)) {
        throw new Error("Payment must be completed before refund request");
      }
      // Partial refunds need a merchant-specific contract and settlement rules.
      if (amountPaisa !== nprToPaisa(intent.amount_npr)) {
        throw new Error("Only full refund requests are supported");
      }
      const prior = await client.query(
        "SELECT * FROM payment_refunds WHERE idempotency_key = $1 FOR UPDATE",
        [idempotencyKey],
      );
      if (prior.rows[0]) {
        if (prior.rows[0].payment_intent_id !== intentId ||
            nprToPaisa(prior.rows[0].amount_npr) !== amountPaisa ||
            prior.rows[0].reason !== reason) {
          throw new Error("IDEMPOTENCY_CONFLICT");
        }
        await client.query("COMMIT");
        return { refund_number: prior.rows[0].refund_number, status: "REQUESTED" };
      }
      const existing = await client.query(
        `SELECT id FROM payment_refunds WHERE payment_intent_id = $1
           AND status IN ('REQUESTED','PROCESSING','COMPLETED') LIMIT 1`,
        [intentId],
      );
      if (existing.rows[0]) throw new Error("A refund request already exists");
      const refundNumber = `REF-${crypto.randomUUID()}`;
      await client.query(
        `INSERT INTO payment_refunds
          (refund_id, refund_number, payment_intent_id, provider, amount,
           amount_npr, currency, reason, status, idempotency_key, created_by, requested_at)
         VALUES ($1,$1,$2,$3,$4,$4,'NPR',$5,'REQUESTED',$6,$7,NOW())`,
        [refundNumber, intentId, intent.provider, amountNpr, reason, idempotencyKey, createdBy],
      );
      await client.query("COMMIT");
      return { refund_number: refundNumber, status: "REQUESTED" };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async refundPayment(
    intentId: string,
    amount_npr: number,
    reason: string,
    idempotencyKey?: string,
    createdBy = "system",
  ): Promise<string> {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Provider refunds require a verified provider contract");
    }
    const intent = await query("SELECT * FROM payment_intents WHERE id = $1", [
      intentId,
    ]);

    if (intent.rows.length === 0) {
      throw new Error("Payment intent not found");
    }

    const paymentIntent = intent.rows[0];
    if (!["ESEWA", "KHALTI"].includes(paymentIntent.provider)) {
      throw new Error("Refund provider is not supported");
    }

    if (paymentIntent.status !== "COMPLETED") {
      throw new Error("Payment must be completed before refund");
    }
    if (amount_npr > Number(paymentIntent.amount_npr)) {
      throw new Error("Refund amount exceeds completed payment");
    }

    // Check idempotency
    if (idempotencyKey) {
      const existing = await query(
        "SELECT * FROM payment_refunds WHERE idempotency_key = $1",
        [idempotencyKey],
      );
      if (existing.rows.length > 0) {
        return existing.rows[0].refund_number;
      }
    }

    const refundNumber = `REF-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    let providerRefundId: string | null = null;

    if (paymentIntent.provider === "ESEWA") {
      providerRefundId = await this.refundEsewaPayment(
        paymentIntent,
        amount_npr,
      );
    } else if (paymentIntent.provider === "KHALTI") {
      providerRefundId = await this.refundKhaltiPayment(
        paymentIntent,
        amount_npr,
      );
    }

    const result = await query(
      `INSERT INTO payment_refunds (
        refund_number, payment_intent_id, provider, amount_npr,
        reason, provider_refund_id, idempotency_key, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING refund_number`,
      [
        refundNumber,
        intentId,
        paymentIntent.provider,
        amount_npr,
        reason,
        providerRefundId,
        idempotencyKey || null,
        createdBy,
      ],
    );

    // Update payment intent status
    await query(
      `UPDATE payment_intents
       SET status = 'REFUNDED', refunded_at = NOW()
       WHERE id = $1`,
      [intentId],
    );

    return result.rows[0].refund_number;
  }

  /**
   * Daily reconciliation with provider
   */
  async reconcilePayments(
    date: Date,
    provider: "ESEWA" | "KHALTI",
    storeId?: string,
  ): Promise<any> {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        `${provider} reconciliation requires a provider report contract`,
      );
    }
    const storeFilter = storeId ? "AND store_id = $3" : "";

    // Get StoreSync data
    const storesyncResult = await query(
      `SELECT 
        COUNT(*) as transaction_count,
        SUM(amount_npr) as total_amount,
        COUNT(*) FILTER (WHERE status = 'COMPLETED') as successful_count,
        SUM(amount_npr) FILTER (WHERE status = 'COMPLETED') as successful_amount,
        COUNT(*) FILTER (WHERE status = 'FAILED') as failed_count,
        SUM(amount_npr) FILTER (WHERE status = 'FAILED') as failed_amount,
        COUNT(*) FILTER (WHERE status = 'REFUNDED') as refunded_count,
        SUM(amount_npr) FILTER (WHERE status = 'REFUNDED') as refunded_amount
      FROM payment_intents
      WHERE provider = $1
        AND DATE(created_at) = $2
        ${storeFilter}`,
      storeId ? [provider, date, storeId] : [provider, date],
    );

    const storesyncData = storesyncResult.rows[0];

    // A missing provider report cannot mean zero settlements. Keep the run
    // pending until a certified report import is available.
    const reconciliationStatus = "PENDING_PROVIDER";

    const result = await query(
      `INSERT INTO payment_reconciliation (
        reconciliation_id, date, reconciliation_date, provider, store_id,
        transaction_count, total_amount_npr,
        successful_count, successful_amount_npr,
        failed_count, failed_amount_npr,
        refunded_count, refunded_amount_npr,
        provider_report_count, provider_report_amount_npr,
        count_discrepancy, amount_discrepancy_npr,
        reconciliation_status
      ) VALUES ('REC-' || gen_random_uuid()::text, $1, $1, $2, $3,
                $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING *`,
      [
        date,
        provider,
        storeId || null,
        storesyncData.transaction_count,
        storesyncData.total_amount,
        storesyncData.successful_count,
        storesyncData.successful_amount,
        storesyncData.failed_count,
        storesyncData.failed_amount,
        storesyncData.refunded_count,
        storesyncData.refunded_amount,
        null,
        null,
        null,
        null,
        reconciliationStatus,
      ],
    );

    return result.rows[0];
  }

  // ============================================
  // eSewa Integration
  // ============================================

  private async initiateEsewaPayment(
    intentNumber: string,
    amount: number,
    _orderReference?: string,
  ): Promise<any> {
    if (!this.ESEWA_MERCHANT_CODE || !this.ESEWA_SECRET_KEY) {
      throw new Error("eSewa is unavailable: merchant credentials are missing");
    }

    if (!this.APP_URL && !this.ESEWA_SUCCESS_URL) {
      throw new Error(
        "APP_URL or ESEWA_SUCCESS_URL is required for eSewa payments",
      );
    }

    const signedData = this.signEsewaData(intentNumber, amount);
    assertSandboxEndpoint(this.ESEWA_API_URL, "rc-epay.esewa.com.np");
    const paymentUrl = `${this.ESEWA_API_URL.replace(/\/$/, "")}/api/epay/main/v2/form`;

    return {
      paymentUrl,
      metadata: {
        sandbox: true,
        form: Object.fromEntries(new URLSearchParams(signedData)),
      },
    };
  }

  private async processEsewaWebhook(
    webhookData: any,
    webhookLogId: string,
  ): Promise<void> {
    const intentNumber = webhookData.transaction_uuid || webhookData.pid;

    const intent = await query(
      "SELECT * FROM payment_intents WHERE intent_number = $1",
      [intentNumber],
    );

    if (intent.rows.length === 0) {
      throw new Error("Payment intent not found for transaction ID");
    }

    if (nprToPaisa(webhookData.total_amount) !== nprToPaisa(intent.rows[0].amount_npr)) {
      throw new Error("Payment amount does not match payment intent");
    }
    if (webhookData.product_code !== this.ESEWA_MERCHANT_CODE) {
      throw new Error(
        "Payment product code does not match merchant configuration",
      );
    }

    // A signed return only identifies the attempt. eSewa's status endpoint is
    // the authority for settlement; the return body cannot mark an order paid.
    const verified = await this.verifyEsewaStatus(intent.rows[0]);
    if (verified.status === "COMPLETED" &&
        webhookData.transaction_code !== verified.reference) {
      throw new Error("eSewa callback and status reference mismatch");
    }
    await this.updatePaymentStatus(intent.rows[0].id, verified.status, verified.reference);

    await query(
      `UPDATE payment_webhook_logs SET payment_intent_id = $1 WHERE id = $2`,
      [intent.rows[0].id, webhookLogId],
    );
  }

  private async verifyEsewaStatus(
    paymentIntent: PaymentIntent,
  ): Promise<{ status: string; reference: string | null }> {
    if (!this.ESEWA_MERCHANT_CODE || !this.ESEWA_SECRET_KEY) {
      return { status: paymentIntent.status, reference: null };
    }

    assertSandboxEndpoint(this.ESEWA_STATUS_URL, "rc.esewa.com.np");
    const url = new URL(
      `${this.ESEWA_STATUS_URL.replace(/\/$/, "")}/api/epay/transaction/status/`,
    );
    url.search = new URLSearchParams({
      product_code: this.ESEWA_MERCHANT_CODE,
      total_amount: String(paymentIntent.amount_npr),
      transaction_uuid: paymentIntent.intent_number,
    }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok)
      throw new Error(`eSewa status verification failed: ${response.status}`);
    const data = (await response.json()) as {
      status?: string;
      total_amount?: number;
      transaction_uuid?: string;
      product_code?: string;
      ref_id?: string | null;
    };
    if (nprToPaisa(data.total_amount) !== nprToPaisa(paymentIntent.amount_npr)) {
      throw new Error("eSewa verification amount mismatch");
    }
    if (data.transaction_uuid !== paymentIntent.intent_number ||
        data.product_code !== this.ESEWA_MERCHANT_CODE) {
      throw new Error("eSewa verification transaction mismatch");
    }
    const status = esewaStatus(data.status);
    if (status === "COMPLETED" && !data.ref_id) {
      throw new Error("eSewa verification has no provider reference");
    }
    return { status, reference: data.ref_id || null };
  }

  private async refundEsewaPayment(
    _paymentIntent: PaymentIntent,
    _amount: number,
  ): Promise<string> {
    if (!this.ESEWA_MERCHANT_CODE || !this.ESEWA_SECRET_KEY) {
      throw new Error("eSewa refund is unavailable: credentials are missing");
    }

    throw new Error(
      "eSewa refund API is not defined by the current integration contract",
    );
  }

  private signEsewaData(intentNumber: string, amount: number): string {
    const signedFieldNames = "total_amount,transaction_uuid,product_code";
    const totalAmount = String(amount);
    const productCode = this.ESEWA_MERCHANT_CODE || "";
    const message = `total_amount=${totalAmount},transaction_uuid=${intentNumber},product_code=${productCode}`;
    const signature = crypto
      .createHmac("sha256", this.ESEWA_SECRET_KEY || "")
      .update(message)
      .digest("base64");
    const params = new URLSearchParams({
      amount: totalAmount,
      tax_amount: "0",
      total_amount: totalAmount,
      transaction_uuid: intentNumber,
      product_code: productCode,
      product_service_charge: "0",
      product_delivery_charge: "0",
      success_url:
        this.ESEWA_SUCCESS_URL || `${this.APP_URL}/payment/esewa/success`,
      failure_url:
        this.ESEWA_FAILURE_URL || `${this.APP_URL}/payment/esewa/failure`,
      signed_field_names: signedFieldNames,
      signature,
    });
    return params.toString();
  }

  // ============================================
  // Khalti Integration
  // ============================================

  private async initiateKhaltiPayment(
    intentNumber: string,
    amount: number,
    metadata?: any,
  ): Promise<any> {
    if (!this.KHALTI_SECRET_KEY || !this.KHALTI_PUBLIC_KEY) {
      throw new Error(
        "Khalti is unavailable: merchant credentials are missing",
      );
    }

    const payload = {
      amount: nprToPaisa(amount),
      purchase_order_id: intentNumber,
      purchase_order_name: metadata?.orderName || "StoreSync Purchase",
      return_url:
        this.KHALTI_RETURN_URL || `${this.APP_URL}/payment/khalti/success`,
      website_url: this.KHALTI_WEBSITE_URL || this.APP_URL,
    };

    if (!payload.return_url || !payload.website_url) {
      throw new Error(
        "KHALTI_RETURN_URL and KHALTI_WEBSITE_URL are required for Khalti payments",
      );
    }
    assertSandboxEndpoint(this.KHALTI_API_URL, "dev.khalti.com");
    const response = await fetch(
      `${this.KHALTI_API_URL.replace(/\/$/, "")}/epayment/initiate/`,
      {
        method: "POST",
        headers: {
          Authorization: `Key ${this.KHALTI_SECRET_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok)
      throw new Error(`Khalti initiation failed: ${response.status}`);
    const data = (await response.json()) as {
      payment_url?: string;
      pidx?: string;
    };
    if (!data.payment_url || !data.pidx)
      throw new Error("Khalti response missing payment_url or pidx");
    assertKhaltiHostedUrl(data.payment_url, data.pidx);
    return {
      paymentUrl: data.payment_url,
      metadata: { sandbox: true, payload, pidx: data.pidx },
    };
  }

  private async processKhaltiWebhook(
    webhookData: any,
    webhookLogId: string,
  ): Promise<void> {
    const purchaseOrderId = webhookData.purchase_order_id;
    const idx = webhookData.pidx;

    const intent = await query(
      "SELECT * FROM payment_intents WHERE intent_number = $1",
      [purchaseOrderId],
    );

    if (intent.rows.length === 0) {
      throw new Error("Payment intent not found for purchase order ID");
    }

    const metadata = intent.rows[0].provider_metadata || {};
    if (metadata.pidx !== idx) throw new Error("Khalti pidx mismatch");
    const verified = await this.verifyKhaltiStatus(intent.rows[0]);
    if (verified.status !== "COMPLETED")
      throw new Error("Khalti payment is not completed");

    await this.updatePaymentStatus(intent.rows[0].id, verified.status, verified.reference);

    await query(
      `UPDATE payment_webhook_logs SET payment_intent_id = $1 WHERE id = $2`,
      [intent.rows[0].id, webhookLogId],
    );
  }

  private async verifyKhaltiStatus(
    paymentIntent: PaymentIntent,
  ): Promise<{ status: string; reference: string | null }> {
    if (!this.KHALTI_SECRET_KEY) {
      return { status: paymentIntent.status, reference: null };
    }

    const metadata =
      typeof paymentIntent.provider_metadata === "string"
        ? JSON.parse(paymentIntent.provider_metadata)
        : paymentIntent.provider_metadata || {};
    const pidx = metadata.pidx || paymentIntent.provider_transaction_id;
    if (!pidx) throw new Error("Khalti payment intent has no pidx");
    assertSandboxEndpoint(this.KHALTI_API_URL, "dev.khalti.com");
    const response = await fetch(
      `${this.KHALTI_API_URL.replace(/\/$/, "")}/epayment/lookup/`,
      {
        method: "POST",
        headers: {
          Authorization: `Key ${this.KHALTI_SECRET_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ pidx }),
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok)
      throw new Error(`Khalti lookup failed: ${response.status}`);
    const data = (await response.json()) as {
      status?: string;
      total_amount?: number;
      pidx?: string;
      transaction_id?: string | null;
    };
    if (data.pidx !== pidx)
      throw new Error("Khalti verification transaction mismatch");
    if (data.total_amount !== nprToPaisa(paymentIntent.amount_npr)) {
      throw new Error("Khalti verification amount mismatch");
    }
    const status = khaltiStatus(data.status);
    if (status === "COMPLETED" && !data.transaction_id) {
      throw new Error("Khalti verification has no transaction ID");
    }
    return { status, reference: data.transaction_id || null };
  }

  private async refundKhaltiPayment(
    _paymentIntent: PaymentIntent,
    _amount: number,
  ): Promise<string> {
    if (!this.KHALTI_SECRET_KEY) {
      throw new Error("Khalti refund is unavailable: credentials are missing");
    }

    throw new Error(
      "Khalti refund API is not defined by the current integration contract",
    );
  }

  // ============================================
  // Helper Methods
  // ============================================

  private async generateIntentNumber(): Promise<string> {
    const result = await query(
      "SELECT generate_payment_intent_number() as number",
    );
    return result.rows[0].number;
  }

  private calculatePaymentSignature(
    intentNumber: string,
    amount: number,
    provider: string,
  ): string {
    const data = `${intentNumber}:${amount}:${provider}`;
    return crypto
      .createHmac(
        "sha256",
        this.ESEWA_SECRET_KEY || this.KHALTI_SECRET_KEY || "default",
      )
      .update(data)
      .digest("hex");
  }

  private calculateWebhookSignature(provider: string, data: any): string {
    if (provider === "ESEWA") {
      const secret = this.ESEWA_SECRET_KEY;
      const signedFieldNames = String(data.signed_field_names || "");
      if (!secret || signedFieldNames !==
          "transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names") return "";
      const message = signedFieldNames
        .split(",")
        .map((field) => `${field}=${data[field] ?? ""}`)
        .join(",");
      return crypto
        .createHmac("sha256", secret)
        .update(message)
        .digest("base64");
    }
    if (provider === "KHALTI") {
      // KPG-2 documents an unsigned browser return. It must be looked up by
      // pidx; an invented HMAC over JSON would give false authentication.
      return "";
    }
    return "";
  }

  private safeEqual(provided: string, calculated: string): boolean {
    if (!provided || !calculated) return false;
    const left = Buffer.from(provided.trim(), "utf8");
    const right = Buffer.from(calculated.trim(), "utf8");
    return left.length === right.length && crypto.timingSafeEqual(left, right);
  }

  private extractWebhookId(provider: string, data: any): string {
    if (provider === "ESEWA") {
      return data.transaction_code || data.transactionId || data.pid || data.tId || "";
    } else if (provider === "KHALTI") {
      return data.pidx || data.idx || data.transaction_id || "";
    }
    return "";
  }

  private extractEventType(provider: string, data: any): string {
    if (provider === "ESEWA") {
      return data.event || "PAYMENT_STATUS";
    } else if (provider === "KHALTI") {
      return data.event || "PAYMENT_COMPLETED";
    }
    return "PAYMENT_STATUS";
  }

  private extractProviderTransactionId(provider: string, data: any): string {
    if (provider === "ESEWA") {
      return data.transaction_code || data.transactionId || data.pid || "";
    } else if (provider === "KHALTI") {
      return data.pidx || data.idx || "";
    }
    return "";
  }

  private extractSignature(headers: any, data: any): string {
    return (
      headers["x-esewa-signature"] ||
      headers["x-khalti-signature"] ||
      headers["signature"] ||
      data?.signature ||
      ""
    );
  }

  private async updatePaymentStatus(
    intentId: string,
    status: string,
    providerReference: string | null,
  ): Promise<void> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        "SELECT * FROM payment_intents WHERE id = $1 FOR UPDATE", [intentId],
      );
      const intent = result.rows[0];
      if (!intent) throw new Error("Payment intent not found");
      if (intent.status === "REFUNDED" || (intent.status === "COMPLETED" && status !== "REFUNDED")) {
        await client.query("COMMIT");
        return;
      }
      if (status === "REFUNDED") {
        if (intent.status !== "COMPLETED" || !intent.provider_transaction_id ||
            !intent.order_reference) {
          throw new Error("Provider refund does not match a completed payment");
        }
        const orderResult = await client.query(
          "SELECT * FROM web_orders WHERE id = $1 FOR UPDATE", [intent.order_reference],
        );
        const order = orderResult.rows[0];
        if (!order || order.payment_status !== "PAID" ||
            order.payment_intent_id !== intent.id || order.payment_method !== intent.provider) {
          throw new Error("Provider refund no longer matches its order");
        }
        await client.query(
          `INSERT INTO payment_evidence
            (payment_intent_id, provider, evidence_type, source_reference,
             amount_npr, currency, observed_status, trust_level,
             verification_status, observed_at, verified_at, created_by)
           VALUES ($1,$2,'PROVIDER_REFUND_STATUS',$3,$4,'NPR','REFUNDED',
                   'OFFICIAL','VERIFIED',NOW(),NOW(),'provider-status')`,
          [intent.id, intent.provider, `${intent.provider_transaction_id}:REFUNDED`, intent.amount_npr],
        );
        await client.query(
          `UPDATE web_orders SET payment_status = 'REFUNDED', updated_at = NOW()
            WHERE id = $1`, [order.id],
        );
        await client.query(
          `INSERT INTO order_events
            (order_id, event_type, from_status, to_status, reason, metadata, created_by)
           VALUES ($1,'PAYMENT_STATUS_CHANGE','PAID','REFUNDED',
                   'Provider status verified',$2::jsonb,'provider-status')`,
          [order.id, JSON.stringify({ payment_intent_id: intent.id, provider: intent.provider })],
        );
        await client.query(
          `UPDATE payment_intents SET status = 'REFUNDED', refunded_at = NOW(),
             updated_at = NOW() WHERE id = $1`, [intent.id],
        );
        const completedRefunds = await client.query(
          `UPDATE payment_refunds SET status = 'COMPLETED',
                  completed_at = COALESCE(completed_at, NOW()), updated_at = NOW()
            WHERE payment_intent_id = $1 AND status IN ('REQUESTED','PROCESSING')
            RETURNING id`, [intent.id],
        );
        if (!completedRefunds.rows.length) {
          const refundNumber = `REF-${crypto.randomUUID()}`;
          await client.query(
            `INSERT INTO payment_refunds
              (refund_id, refund_number, payment_intent_id, provider, amount,
               amount_npr, currency, reason, status, created_by, requested_at,
               completed_at)
             VALUES ($1,$1,$2,$3,$4,$4,'NPR',
                     'Provider refund observed','COMPLETED','provider-status',NOW(),NOW())`,
            [refundNumber, intent.id, intent.provider, intent.amount_npr],
          );
        }
        await client.query("COMMIT");
        return;
      }
      if (status === "COMPLETED") {
        if (!providerReference || !intent.order_reference ||
            !["ESEWA", "KHALTI"].includes(intent.provider)) {
          throw new Error("Verified payment is missing its order or provider reference");
        }
        const orderResult = await client.query(
          "SELECT * FROM web_orders WHERE id = $1 FOR UPDATE", [intent.order_reference],
        );
        const order = orderResult.rows[0];
        if (!order || order.customer_id !== intent.customer_id ||
            order.store_id !== intent.store_id ||
            order.payment_method !== intent.provider ||
            order.currency !== MARKET.currencyCode ||
            nprToPaisa(order.total_amount) !== nprToPaisa(intent.amount_npr) ||
            !["PENDING", "PAID"].includes(order.payment_status) ||
            ["CANCELLED", "FAILED"].includes(order.status) ||
            (order.payment_status === "PAID" && order.payment_intent_id !== intent.id)) {
          throw new Error("Verified payment no longer matches its order");
        }
        const evidence = await client.query(
          `INSERT INTO payment_evidence
            (payment_intent_id, provider, evidence_type, source_reference,
             amount_npr, currency, observed_status, trust_level,
             verification_status, observed_at, verified_at, created_by)
           VALUES ($1,$2,'PROVIDER_STATUS',$3,$4,'NPR','COMPLETED',
                   'OFFICIAL','VERIFIED',NOW(),NOW(),'provider-status')
           ON CONFLICT (provider, source_reference) DO NOTHING RETURNING id`,
          [intent.id, intent.provider, providerReference, intent.amount_npr],
        );
        if (!evidence.rows[0]) {
          const prior = await client.query(
            `SELECT payment_intent_id FROM payment_evidence
              WHERE provider = $1 AND source_reference = $2`,
            [intent.provider, providerReference],
          );
          if (prior.rows[0]?.payment_intent_id !== intent.id) {
            throw new Error("Provider reference belongs to another payment");
          }
        }
        const reservations = await client.query(
          `SELECT status, expires_at > NOW() AS unexpired FROM stock_reservations
            WHERE order_id = $1 FOR UPDATE`, [order.id],
        );
        const stockHeld = reservations.rows.length > 0 && reservations.rows.every(
          (row) => row.status === "ACTIVE" && row.unexpired === true,
        );
        await client.query(
          `UPDATE web_orders SET payment_status = 'PAID', payment_intent_id = $2,
             status = CASE WHEN status = 'PENDING_PAYMENT' AND $3::boolean
                           THEN 'RECEIVED' ELSE status END,
             updated_at = NOW()
            WHERE id = $1`,
          [order.id, intent.id, stockHeld],
        );
        if (order.payment_status !== "PAID") {
          await client.query(
            `INSERT INTO order_events
              (order_id, event_type, from_status, to_status, reason, metadata, created_by)
             VALUES ($1,'PAYMENT_STATUS_CHANGE','PENDING','PAID',
                     $3,$2::jsonb,'provider-status')`,
            [order.id, JSON.stringify({ payment_intent_id: intent.id, provider: intent.provider,
              fulfillment_review_required: !stockHeld }),
              stockHeld ? "Provider status verified" : "Provider paid after stock reservation expired; fulfillment review required"],
          );
        }
      }
      await client.query(
        `UPDATE payment_intents SET status = $2::varchar,
           provider_transaction_id = CASE WHEN $2::varchar = 'COMPLETED' THEN $3 ELSE provider_transaction_id END,
           completed_at = CASE WHEN $2::varchar = 'COMPLETED' THEN COALESCE(completed_at,NOW()) ELSE completed_at END,
           updated_at = NOW() WHERE id = $1`,
        [intentId, status, providerReference],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private assertProviderAvailable(
    provider: "ESEWA" | "KHALTI" | "CASH" | "CARD" | "MOCK_QR",
  ): void {
    if (provider === "CASH") return;
    if (provider === "MOCK_QR") {
      if (process.env.NODE_ENV === "production") {
        throw new Error("Mock QR payments are disabled in production");
      }
      if (process.env.ENABLE_PAYMENT_MOCK !== "true") {
        throw new Error("Mock QR payments are disabled");
      }
      return;
    }
    if (process.env.ENABLE_ELECTRONIC_PAYMENTS !== "true") {
      throw new Error("Electronic payments are disabled for the Nepal pilot");
    }
    if (provider === "CARD") {
      throw new Error("Card payments have no certified provider contract");
    }
    if (
      provider === "ESEWA" &&
      (!this.ESEWA_MERCHANT_CODE || !this.ESEWA_SECRET_KEY)
    ) {
      throw new Error("eSewa is unavailable: merchant credentials are missing");
    }
    if (
      provider === "KHALTI" &&
      (!this.KHALTI_SECRET_KEY || !this.KHALTI_PUBLIC_KEY)
    ) {
      throw new Error(
        "Khalti is unavailable: merchant credentials are missing",
      );
    }
  }
}
