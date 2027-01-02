CREATE TABLE founder_story_keys (
  founder_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  slot integer NOT NULL CHECK(slot BETWEEN 1 AND 1000),
  token_hash text PRIMARY KEY CHECK(token_hash ~ '^[0-9a-f]{64}$'),
  issued_by uuid NOT NULL,
  consent_recorded_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid,
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE UNIQUE INDEX one_active_story ON founder_story_keys(founder_id) WHERE revoked_at IS NULL;
ALTER TABLE founder_story_keys ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'storesync_app') THEN
CREATE POLICY backend_story ON founder_story_keys FOR ALL TO storesync_app USING(true) WITH CHECK(true);
GRANT SELECT, INSERT, UPDATE(revoked_at,revoked_by) ON founder_story_keys TO storesync_app;
END IF; END $$;
