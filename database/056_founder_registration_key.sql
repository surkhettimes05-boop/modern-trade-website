-- Pin on first registration under the existing campaign row lock.
-- Do not backfill from an arbitrary runtime key when signed passes already exist.
ALTER TABLE founding_campaign_state ADD COLUMN registration_key_marker text
  CHECK (registration_key_marker IS NULL OR registration_key_marker ~ '^[0-9a-f]{64}$');
