import { randomUUID } from "node:crypto";
import { query } from "../../database/connection.js";
import { PaymentService } from "../paymentService.js";

test("canonical migrations support payment intent writes and one active electronic attempt", async () => {
  const organizationId = randomUUID();
  const storeId = randomUUID();
  const orderReference = randomUUID();
  await query(
    `INSERT INTO organizations (id, organization_name, country_code, default_currency_code,
                                default_locale, default_timezone, tax_regime, status)
     VALUES ($1, $2, 'NP', 'NPR', 'en-NP', 'Asia/Kathmandu', 'IRD', 'ACTIVE')`,
    [organizationId, `Payment test ${organizationId}`],
  );
  await query(
    `INSERT INTO stores (id, name_en, address_en, phone, status, organization_id,
                         country_code, currency_code, locale, timezone)
     VALUES ($1, $2, 'QA only', '9800000000', 'PUBLISHED', $3,
             'NP', 'NPR', 'en-NP', 'Asia/Kathmandu')`,
    [storeId, `Payment store ${storeId}`, organizationId],
  );

  const cash = await new PaymentService().createPaymentIntent({
    provider: "CASH", amount_npr: 100.25, store_id: storeId,
    idempotency_key: `cash-${storeId}`,
  });
  expect(cash).toMatchObject({
    provider: "CASH", amount_npr: "100.25", amount: "100.25",
    intent_id: cash.intent_number,
  });

  const first = `PAY-${randomUUID()}`;
  await query(
    `INSERT INTO payment_intents (intent_id, intent_number, provider, payment_method,
                                  amount, amount_npr, currency, status, order_reference, store_id)
     VALUES ($1, $1, 'KHALTI', 'KHALTI', 100.25, 100.25, 'NPR', 'PROCESSING', $2, $3)`,
    [first, orderReference, storeId],
  );
  await expect(query(
    `INSERT INTO payment_intents (intent_id, intent_number, provider, payment_method,
                                  amount, amount_npr, currency, status, order_reference, store_id)
     VALUES ($1, $1, 'KHALTI', 'KHALTI', 100.25, 100.25, 'NPR', 'PENDING', $2, $3)`,
    [`PAY-${randomUUID()}`, orderReference, storeId],
  )).rejects.toMatchObject({ code: "23505" });
});

test("verified provider status records evidence and pays its matching order atomically", async () => {
  const organizationId = randomUUID();
  const storeId = randomUUID();
  const customerId = randomUUID();
  const orderId = randomUUID();
  const intentNumber = `PAY-${randomUUID()}`;
  const transactionId = `ES-${randomUUID()}`;
  await query(
    `INSERT INTO organizations (id, organization_name, country_code, default_currency_code,
                                default_locale, default_timezone, tax_regime, status)
     VALUES ($1, $2, 'NP', 'NPR', 'en-NP', 'Asia/Kathmandu', 'IRD', 'ACTIVE')`,
    [organizationId, `Payment verification ${organizationId}`],
  );
  await query(
    `INSERT INTO stores (id, name_en, address_en, phone, status, organization_id,
                         country_code, currency_code, locale, timezone)
     VALUES ($1, $2, 'QA only', '9800000000', 'PUBLISHED', $3,
             'NP', 'NPR', 'en-NP', 'Asia/Kathmandu')`,
    [storeId, `Verification store ${storeId}`, organizationId],
  );
  await query(
    `INSERT INTO customers (id, phone_normalized, phone_hash, status, verification_status)
     VALUES ($1, $2, $3, 'ACTIVE', 'VERIFIED')`,
    [customerId, `98${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`, randomUUID()],
  );
  await query(
    `INSERT INTO web_orders (id, order_number, customer_id, store_id, status,
       subtotal, total_amount, currency, payment_method, payment_status)
     VALUES ($1, $2, $3, $4, 'PENDING_PAYMENT', 100.25, 100.25, 'NPR', 'ESEWA', 'PENDING')`,
    [orderId, `WO-${orderId}`, customerId, storeId],
  );
  const inserted = await query(
    `INSERT INTO payment_intents (intent_id, intent_number, order_id, order_reference,
       provider, payment_method, amount, amount_npr, currency, status, customer_id, store_id)
     VALUES ($1,$1,$2::uuid,$2::text,'ESEWA','ESEWA',100.25,100.25,'NPR','PENDING',$3,$4)
     RETURNING id`,
    [intentNumber, orderId, customerId, storeId],
  );
  const intentId = inserted.rows[0].id;
  process.env.ESEWA_MERCHANT_CODE = "EPAYTEST";
  process.env.ESEWA_SECRET_KEY = "contract-test-only";
  const providerFetch = jest.spyOn(global, "fetch").mockResolvedValue({
    ok: true,
    json: async () => ({ product_code: "EPAYTEST", transaction_uuid: intentNumber,
      total_amount: 100.25, status: "COMPLETE", ref_id: transactionId }),
  } as Response);
  try {
    const service = new PaymentService();
    const verified = await service.verifyPaymentStatus(intentId);
    expect(verified.status).toBe("COMPLETED");
    await service.verifyPaymentStatus(intentId);
    const order = await query("SELECT status, payment_status, payment_intent_id FROM web_orders WHERE id = $1", [orderId]);
    // This synthetic order has no stock reservation, so it must stay out of fulfillment.
    expect(order.rows[0]).toMatchObject({ status: "PENDING_PAYMENT", payment_status: "PAID", payment_intent_id: intentId });
    const evidence = await query("SELECT COUNT(*)::int AS count FROM payment_evidence WHERE payment_intent_id = $1", [intentId]);
    expect(evidence.rows[0].count).toBe(1);
    const requestKey = randomUUID();
    const refund = await service.requestRefund(intentId, 100.25, "Customer returned all items", requestKey, customerId);
    expect(refund.status).toBe("REQUESTED");
    expect(await service.requestRefund(intentId, 100.25, "Customer returned all items", requestKey, customerId)).toEqual(refund);
    const pendingRefund = await query("SELECT status, provider_refund_id FROM payment_refunds WHERE refund_number = $1", [refund.refund_number]);
    expect(pendingRefund.rows[0]).toMatchObject({ status: "REQUESTED", provider_refund_id: null });
    providerFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ product_code: "EPAYTEST", transaction_uuid: intentNumber,
        total_amount: 100.25, status: "FULL_REFUND", ref_id: transactionId }),
    } as Response);
    const refunded = await service.verifyPaymentStatus(intentId);
    expect(refunded.status).toBe("REFUNDED");
    const refundedOrder = await query("SELECT payment_status FROM web_orders WHERE id = $1", [orderId]);
    expect(refundedOrder.rows[0].payment_status).toBe("REFUNDED");
    const completedRefund = await query(
      "SELECT status, completed_at FROM payment_refunds WHERE refund_number = $1",
      [refund.refund_number],
    );
    expect(completedRefund.rows[0].status).toBe("COMPLETED");
    expect(completedRefund.rows[0].completed_at).toBeTruthy();
    await service.verifyPaymentStatus(intentId);
    const refundCount = await query(
      "SELECT COUNT(*)::int AS count FROM payment_refunds WHERE payment_intent_id = $1",
      [intentId],
    );
    expect(refundCount.rows[0].count).toBe(1);
    const externallyRefundedOrderId = randomUUID();
    const externallyRefundedIntentNumber = `PAY-${randomUUID()}`;
    await query(
      `INSERT INTO web_orders (id, order_number, customer_id, store_id, status,
         subtotal, total_amount, currency, payment_method, payment_status)
       VALUES ($1,$2,$3,$4,'RECEIVED',100.25,100.25,'NPR','ESEWA','PAID')`,
      [externallyRefundedOrderId, `WO-${externallyRefundedOrderId}`, customerId, storeId],
    );
    const externalIntent = await query(
      `INSERT INTO payment_intents (intent_id, intent_number, order_id, order_reference,
         provider, payment_method, amount, amount_npr, currency, status,
         provider_transaction_id, customer_id, store_id)
       VALUES ($1,$1,$2::uuid,$2::text,'ESEWA','ESEWA',100.25,100.25,'NPR',
               'COMPLETED',$3,$4,$5) RETURNING id`,
      [externallyRefundedIntentNumber, externallyRefundedOrderId,
        `ES-${randomUUID()}`, customerId, storeId],
    );
    await query("UPDATE web_orders SET payment_intent_id = $2 WHERE id = $1",
      [externallyRefundedOrderId, externalIntent.rows[0].id]);
    providerFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ product_code: "EPAYTEST",
        transaction_uuid: externallyRefundedIntentNumber, total_amount: 100.25,
        status: "FULL_REFUND" }),
    } as Response);
    await service.verifyPaymentStatus(externalIntent.rows[0].id);
    const observedRefund = await query(
      "SELECT status, reason FROM payment_refunds WHERE payment_intent_id = $1",
      [externalIntent.rows[0].id],
    );
    expect(observedRefund.rows).toMatchObject([
      { status: "COMPLETED", reason: "Provider refund observed" },
    ]);
  } finally {
    providerFetch.mockRestore();
    delete process.env.ESEWA_MERCHANT_CODE;
    delete process.env.ESEWA_SECRET_KEY;
  }
});
