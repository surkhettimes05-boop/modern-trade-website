-- A browser cart may be submitted again after a timeout or page refresh.
-- Keep its source ID after the merge so retries never add quantities twice.
CREATE TABLE browser_cart_merges (
  source_id UUID PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  cart_id UUID REFERENCES shopping_carts(id) ON DELETE SET NULL,
  payload_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX browser_cart_merges_customer_store_idx
  ON browser_cart_merges(customer_id, store_id, created_at DESC);

ALTER TABLE browser_cart_merges ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'storesync_app') THEN
    CREATE POLICY storesync_backend_access ON browser_cart_merges
      FOR ALL TO storesync_app USING (true) WITH CHECK (true);
    GRANT SELECT, INSERT, UPDATE, DELETE ON browser_cart_merges TO storesync_app;
  END IF;
END $$;
