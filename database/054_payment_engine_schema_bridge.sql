-- Bridge the legacy expansion-phase payment tables to the later payment
-- service contract. phase4_payment_schema.sql was never in the canonical
-- migration manifest, so CREATE TABLE IF NOT EXISTS there cannot be used.

ALTER TABLE payment_intents
  ADD COLUMN IF NOT EXISTS intent_number VARCHAR(100),
  ADD COLUMN IF NOT EXISTS amount_npr NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS order_reference VARCHAR(100),
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES stores(id),
  ADD COLUMN IF NOT EXISTS device_id VARCHAR(100),
  ADD COLUMN IF NOT EXISTS provider_transaction_id VARCHAR(100),
  ADD COLUMN IF NOT EXISTS provider_payment_url VARCHAR(500),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS signature VARCHAR(255);

UPDATE payment_intents
   SET intent_number = COALESCE(intent_number, intent_id),
       amount_npr = COALESCE(amount_npr, amount),
       order_reference = COALESCE(order_reference, order_id::text)
 WHERE intent_number IS NULL OR amount_npr IS NULL OR order_reference IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_intents_number
  ON payment_intents(intent_number) WHERE intent_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_intents_customer_order
  ON payment_intents(customer_id, order_reference, created_at DESC);

CREATE SEQUENCE IF NOT EXISTS payment_intent_seq;
CREATE OR REPLACE FUNCTION generate_payment_intent_number()
RETURNS VARCHAR AS $$
BEGIN
  RETURN 'PAY-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-'
    || LPAD(nextval('payment_intent_seq')::TEXT, 6, '0');
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS payment_webhook_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider VARCHAR(20) NOT NULL,
  webhook_id VARCHAR(100),
  event_type VARCHAR(50) NOT NULL,
  payment_intent_id UUID REFERENCES payment_intents(id),
  provider_transaction_id VARCHAR(100),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  request_headers JSONB,
  request_body JSONB,
  signature_provided VARCHAR(255),
  signature_calculated VARCHAR(255),
  signature_valid BOOLEAN,
  processed_at TIMESTAMPTZ,
  processing_status VARCHAR(20),
  processing_error TEXT,
  is_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  original_webhook_id UUID REFERENCES payment_webhook_logs(id),
  metadata JSONB,
  UNIQUE(provider, webhook_id)
);

ALTER TABLE payment_reconciliation
  ADD COLUMN IF NOT EXISTS reconciliation_date DATE,
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES stores(id),
  ADD COLUMN IF NOT EXISTS transaction_count INTEGER,
  ADD COLUMN IF NOT EXISTS total_amount_npr NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS successful_count INTEGER,
  ADD COLUMN IF NOT EXISTS successful_amount_npr NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS failed_count INTEGER,
  ADD COLUMN IF NOT EXISTS failed_amount_npr NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS refunded_count INTEGER,
  ADD COLUMN IF NOT EXISTS refunded_amount_npr NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS provider_report_count INTEGER,
  ADD COLUMN IF NOT EXISTS provider_report_amount_npr NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS count_discrepancy INTEGER,
  ADD COLUMN IF NOT EXISTS amount_discrepancy_npr NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS reconciliation_status VARCHAR(20),
  ADD COLUMN IF NOT EXISTS reconciled_by VARCHAR(100),
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS notes TEXT;

UPDATE payment_reconciliation
   SET reconciliation_date = COALESCE(reconciliation_date, date)
 WHERE reconciliation_date IS NULL;

ALTER TABLE payment_refunds
  ADD COLUMN IF NOT EXISTS refund_number VARCHAR(100),
  ADD COLUMN IF NOT EXISTS amount_npr NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS currency VARCHAR(3) DEFAULT 'NPR',
  ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(100);

UPDATE payment_refunds
   SET refund_number = COALESCE(refund_number, refund_id),
       amount_npr = COALESCE(amount_npr, amount),
       requested_at = COALESCE(requested_at, created_at)
 WHERE refund_number IS NULL OR amount_npr IS NULL OR requested_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_refunds_number
  ON payment_refunds(refund_number) WHERE refund_number IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_refunds_idempotency
  ON payment_refunds(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- The row lock in PaymentService serializes initiations. This index is a
-- second line of defense across processes and protects older call sites.
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_intents_active_order_provider
  ON payment_intents(order_reference, provider)
  WHERE order_reference IS NOT NULL
    AND provider IN ('ESEWA', 'KHALTI')
    AND status IN ('CREATED', 'PROCESSING', 'PENDING', 'COMPLETED', 'REFUNDED');
