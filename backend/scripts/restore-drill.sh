#!/usr/bin/env bash
# Run on a private recovery host with a locally available PostgreSQL image.
set -euo pipefail
umask 077
: "${AGE_IDENTITY:?}" "${RESTORE_IMAGE:?}"
file=${1:?Supply the downloaded .dump.age filename in the current directory}
[[ "$file" =~ ^website-[0-9]{8}T[0-9]{6}Z-[0-9a-f-]+\.dump\.age$ ]]
test -s "$file"
[[ $(sha256sum "$file") == "$(cat "$file.sha256")" ]]
# No network, ports, host volumes or connection string. Destroy the container on exit.
id=$(docker run --pull=never --network none --rm -d -e POSTGRES_HOST_AUTH_METHOD=trust "$RESTORE_IMAGE")
trap 'docker rm -f "$id" >/dev/null' EXIT
for i in {1..60}; do
  if docker exec "$id" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$id" createdb -U postgres drill
age -d -i "$AGE_IDENTITY" "$file" | docker exec -i "$id" pg_restore --no-owner --no-privileges --exit-on-error --single-transaction -U postgres -d drill
docker exec -i "$id" psql -X -v ON_ERROR_STOP=1 -U postgres -d drill <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM public.schema_migrations) THEN RAISE EXCEPTION 'No migration ledger'; END IF;
  IF EXISTS (SELECT campaign_key, founder_number FROM public.founding_members GROUP BY 1,2 HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate number'; END IF;
END $$;
SELECT (SELECT count(*) FROM public.customers) customers,
       (SELECT count(*) FROM public.founding_members) members,
       (SELECT count(*) FROM public.web_orders) orders,
       (SELECT count(*) FROM public.sales) sales,
       (SELECT count(*) FROM public.tenders) tenders;
SQL
