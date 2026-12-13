-- Native COD shares store, catalogue, policy, cash, recovery, and security
-- approvals with the website. Its OTP identity journey needs its own signoff.
ALTER TABLE web_checkout_release_approvals
  DROP CONSTRAINT IF EXISTS web_checkout_release_approvals_gate_key_check;
ALTER TABLE web_checkout_release_approvals
  ADD CONSTRAINT web_checkout_release_approvals_gate_key_check
  CHECK (gate_key IN (
    'store_contact_hours', 'catalogue_prices_stock', 'delivery_area_fees',
    'privacy_terms_returns_cod', 'nepal_tax', 'google_identity',
    'cod_cash_operations', 'recovery_monitoring', 'security_release',
    'app_identity'
  ));
