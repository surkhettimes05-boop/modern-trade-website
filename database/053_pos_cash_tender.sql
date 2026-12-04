-- Link completed cash POS sales to a shift and retain the physical tender.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES shifts(id);
CREATE INDEX IF NOT EXISTS idx_sales_shift_id ON sales(shift_id);

ALTER TABLE tenders
  ADD COLUMN IF NOT EXISTS cash_received DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS change_amount DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS collected_by VARCHAR(100);

ALTER TABLE tenders
  ADD CONSTRAINT chk_pos_cash_tender_amounts
  CHECK (
    cash_received IS NULL OR
    (tender_type = 'CASH' AND amount >= 0 AND cash_received >= amount
      AND change_amount = cash_received - amount)
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'storesync_app') THEN
    GRANT SELECT, INSERT ON tenders TO storesync_app;
    GRANT SELECT, UPDATE ON sales, shifts TO storesync_app;
  END IF;
END
$$;
