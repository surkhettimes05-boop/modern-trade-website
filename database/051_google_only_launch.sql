-- Google is the account proof for new web customers. A contact phone is
-- collected with an order and is not treated as a verified account key.
ALTER TABLE customers ALTER COLUMN phone_normalized DROP NOT NULL;
ALTER TABLE customers ALTER COLUMN phone_hash DROP NOT NULL;

-- Creator access is granted only to a Google identity whose verified email
-- matches the contact email of exactly one active, staff-created creator.
-- Subsequent sign-ins use the immutable Firebase subject, not the email.
CREATE TABLE creator_external_identities (
  creator_id UUID PRIMARY KEY REFERENCES creators(id) ON DELETE CASCADE,
  provider VARCHAR(32) NOT NULL CHECK (provider = 'FIREBASE_GOOGLE'),
  provider_subject VARCHAR(255) NOT NULL,
  verified_email VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_subject)
);

ALTER TABLE creator_external_identities ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'storesync_app') THEN
    CREATE POLICY storesync_backend_access ON creator_external_identities
      FOR ALL TO storesync_app USING (true) WITH CHECK (true);
    GRANT SELECT, INSERT, UPDATE, DELETE ON creator_external_identities TO storesync_app;
  END IF;
END $$;
