#!/usr/bin/env bash
# Simulated commands only. No network or database.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
export PATH="$tmp:$PATH" TESTROOT="$tmp"
export PGHOST=fixture PGDATABASE=fixture PGUSER=fixture PGPASSWORD=fixture PGSSLROOTCERT=fixture
export AGE_RECIPIENT=age1fixture BACKUP_BUCKET=fixture BACKUP_ENDPOINT=https://example.invalid
export AWS_ACCESS_KEY_ID=fixture AWS_SECRET_ACCESS_KEY=fixture
cat > pg_dump <<'MOCK'
#!/bin/bash
[[ "$PGSSLMODE" == verify-full && "$PGOPTIONS" == *read_only=on* ]] || exit 2
echo fixture > store.dump
MOCK
cat > pg_restore <<'MOCK'
#!/bin/bash
for t in schema_migrations web_orders customers shopping_carts sales shifts tenders founding_members; do
  if [[ "$t" != "$SKIP" ]]; then echo "TABLE DATA public $t owner"; fi
done
MOCK
cat > age <<'MOCK'
#!/bin/bash
[[ "$1" == -r && "$3" == -o ]] || exit 3
echo sealed > "$4"
MOCK
cat > aws <<'MOCK'
#!/bin/bash
set -eu
if [[ "$6" == s3* ]]; then
  cp "$TESTROOT/${6##*/}" "$7"
  if [[ -n "${CORRUPT:-}" ]]; then echo bad >> "$7"; fi
else
  [[ "$6" == *.age || "$6" == *.age.sha256 ]]
  [[ ! -e store.dump ]]
  cp "$6" "$TESTROOT/"
fi
MOCK
chmod +x pg_dump pg_restore age aws
run() { bash "$here/backup-website.sh"; }
unset BACKUP_OUTPUT
BACKUP_OUTPUT="$tmp/sealed" run
(cd sealed && sha256sum -c *.sha256 && test "$(ls -1 | wc -l)" -eq 2)
if BACKUP_ENDPOINT=http://example.invalid run; then exit 1; fi
if SKIP=customers run; then exit 1; fi
if compgen -G '*.age' >/dev/null; then exit 1; fi
if CORRUPT=yes run; then exit 1; fi
if compgen -G '*.sha256' >/dev/null; then exit 1; fi
rm -f ./*.age
run
sha256sum -c ./*.sha256
echo bad >> ./*.age
export AGE_IDENTITY=fixture RESTORE_IMAGE=fixture
if bash "$here/restore-drill.sh" website-*.age; then exit 1; fi
echo "Backup guard tests passed"
