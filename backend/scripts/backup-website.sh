#!/usr/bin/env bash
# Website only. Never run this job with application write credentials.
set -euo pipefail
umask 077
: "${PGHOST:?}" "${PGDATABASE:?}" "${PGUSER:?}" "${PGPASSWORD:?}" "${PGSSLROOTCERT:?}"
: "${AGE_RECIPIENT:?}"
output=${BACKUP_OUTPUT:-}
if [[ -z "$output" ]]; then
: "${BACKUP_BUCKET:?}" "${BACKUP_ENDPOINT:?}"
: "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
[[ "$BACKUP_ENDPOINT" =~ ^https://[a-zA-Z0-9.-]+$ && "$BACKUP_BUCKET" =~ ^[a-z0-9][a-z0-9.-]+$ ]]
else
  [[ "$output" == /* && ! -e "$output" ]]
fi
[[ "$AGE_RECIPIENT" =~ ^age1[a-z0-9]+$ ]]
export PGSSLMODE=verify-full PGCONNECT_TIMEOUT=15
export PGOPTIONS='-c default_transaction_read_only=on'
export AWS_EC2_METADATA_DISABLED=true
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
cd "$d"
# Keep credentials out of command arguments. Do not accept a partial schema.
pg_dump --no-password --schema=public --format=custom --lock-wait-timeout=30s --file=store.dump
unset PGPASSWORD
pg_restore --list store.dump > toc
for table in schema_migrations web_orders customers shopping_carts sales shifts tenders founding_members; do
  grep -Fq "TABLE DATA public $table " toc || { echo "Missing $table in archive" >&2; exit 1; }
done
file="website-$(date -u +%Y%m%dT%H%M%SZ)-$(cat /proc/sys/kernel/random/uuid).dump.age"
age -r "$AGE_RECIPIENT" -o "$file" store.dump
test -s "$file"
rm -f store.dump
sha256sum "$file" > "$file.sha256"
if [[ -n "$output" ]]; then
  mkdir -m 700 "$output"
  mv "$file" "$file.sha256" "$output/"
  echo "Encrypted archive staged for upload"
  exit 0
fi
dest="s3://$BACKUP_BUCKET/pasalho/website"
copy() { aws --endpoint-url "$BACKUP_ENDPOINT" s3 cp --only-show-errors "$1" "$2"; }
copy "$file" "$dest/$file"
copy "$dest/$file" check.age
cmp "$file" check.age
copy "$file.sha256" "$dest/$file.sha256"
echo "Encrypted archive verified: $file"
