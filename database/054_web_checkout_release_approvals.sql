-- Human release evidence is separate from structural catalogue checks.
-- Recording an approval names the signer and preserves a review reference;
-- revocation closes public checkout through the runtime approval check.
CREATE TABLE IF NOT EXISTS web_checkout_release_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gate_key VARCHAR(64) NOT NULL UNIQUE,
  signer_name VARCHAR(120) NOT NULL CHECK (LENGTH(BTRIM(signer_name)) >= 3),
  evidence_reference VARCHAR(500) NOT NULL CHECK (LENGTH(BTRIM(evidence_reference)) >= 8),
  approved_by UUID NOT NULL REFERENCES staff(id),
  approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_by UUID REFERENCES staff(id),
  revoked_at TIMESTAMPTZ,
  CHECK (gate_key IN (
    'store_contact_hours', 'catalogue_prices_stock', 'delivery_area_fees',
    'privacy_terms_returns_cod', 'nepal_tax', 'google_identity',
    'cod_cash_operations', 'recovery_monitoring', 'security_release'
  )),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'storesync_app') THEN
    GRANT SELECT, INSERT, UPDATE ON web_checkout_release_approvals TO storesync_app;
  END IF;
END $$;
