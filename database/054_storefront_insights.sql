CREATE TABLE web_order_feedback (
    order_id UUID PRIMARY KEY REFERENCES web_orders(id) ON DELETE CASCADE,
    motivation VARCHAR(500) NOT NULL,
    hesitation VARCHAR(500) NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (length(trim(motivation)) + length(trim(hesitation)) > 0)
);

CREATE INDEX web_order_feedback_by_date ON web_order_feedback (submitted_at DESC);

CREATE TABLE storefront_monthly_profit (
    month DATE PRIMARY KEY CHECK (extract(day FROM month) = 1),
    profit_npr NUMERIC(16, 2) NOT NULL,
    visitors INTEGER NOT NULL CHECK (visitors > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE web_order_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE storefront_monthly_profit ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'storesync_app') THEN
    CREATE POLICY storesync_backend_access ON web_order_feedback
      FOR ALL TO storesync_app USING (true) WITH CHECK (true);
    CREATE POLICY storesync_backend_access ON storefront_monthly_profit
      FOR ALL TO storesync_app USING (true) WITH CHECK (true);
    REVOKE UPDATE, DELETE ON web_order_feedback FROM storesync_app;
    REVOKE DELETE ON storefront_monthly_profit FROM storesync_app;
    GRANT SELECT, INSERT ON web_order_feedback TO storesync_app;
    GRANT SELECT, INSERT, UPDATE ON storefront_monthly_profit TO storesync_app;
  END IF;
END $$;
