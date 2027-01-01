-- Run against an empty isolated test campaign after migration 057.
-- psql -v ON_ERROR_STOP=1 -f scripts/check-founder-holds.sql
DO $$
DECLARE slots integer[];
BEGIN
  SELECT array_agg(slot ORDER BY slot) INTO slots
    FROM founder_public_slots('FOUNDING_1000', 1000);
  IF slots IS DISTINCT FROM ARRAY(
    SELECT n FROM generate_series(75,1000) n WHERE n NOT IN (555,777) ORDER BY n
  ) THEN
    RAISE EXCEPTION 'Expected 924 public founding numbers with 76 holds';
  END IF;
  IF EXISTS (SELECT 1 FROM founder_public_slots('FOUNDING_1000',74)) THEN
    RAISE EXCEPTION 'First 74 numbers must stay reserved';
  END IF;
END $$;
