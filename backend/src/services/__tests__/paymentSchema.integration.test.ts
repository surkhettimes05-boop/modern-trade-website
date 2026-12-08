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
