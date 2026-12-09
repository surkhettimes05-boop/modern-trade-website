# Phase 10 deployment and recovery runbook

Last updated: 2026-12-05

## Architecture

The local Compose stack contains PostgreSQL, Redis, the backend, and the Next.js frontend. The frontend is built with `API_URL=http://backend:3001`; it does not point at localhost inside the container. The `migrate` service is behind the `release` profile and is not a dependency of `backend`: run it explicitly and stop if it fails before starting the backend. This sample uses the shared `storesync` database role and is not a production least-privilege deployment.

## Reproducible deployment

```text
docker compose -f backend/docker-compose.yml config
docker compose -f backend/docker-compose.yml build
docker compose -f backend/docker-compose.yml --profile release run --rm migrate
docker compose -f backend/docker-compose.yml up -d
curl http://localhost:3001/api/health/ready
curl http://localhost:3000/
```

Production requires the core secrets validated by the application. `DEFAULT_MAP_PROVIDER` is empty by default; optional providers and electronic payments remain fail-closed. Use separate `storesync_app` runtime and `storesync_migrator` migration roles. Give the migration connection and a durable, explicitly mounted `DATABASE_BACKUP_DIR` only to a one-shot release job. `deploy:migrate` refuses a missing or relative production backup directory and checks that `pg_restore --list` can read the nonempty dump before applying any SQL. This archive check is not a restore drill; verify the mount and restore separately. The web image starts the API directly; production startup rejects `RUN_DEPLOY_MIGRATIONS_ON_START=true` and any nonempty `MIGRATION_DATABASE_URL`, `DATABASE_BACKUP_URL`, or `BOOTSTRAP_ADMIN_PASSWORD` in the web process. The migration and bootstrap scripts still receive their credentials when run separately.

## Current Render rollout gate

The 2026-12-04 main deployment of `36aaebf` built but failed readiness; Render kept the previous revision live. The failed instance logged repeated 503 responses without the check body, so the exact dependency failure remains unproven. The failed new instance logged a completed SELECT query (1,873 ms) and a successful Redis connection during startup; no query or Redis health error appeared in the sampled rollout, and memory stayed far below its limit. This narrows the next check to the actual migration ledger and later readiness checks without proving which one failed. A missing migration 053 is the leading inference, not a diagnosis. The connected Render web service lists `MIGRATION_DATABASE_URL`, `DATABASE_BACKUP_URL`, and `BOOTSTRAP_ADMIN_PASSWORD` among its direct environment variable names; the connector does not expose their values. Before another promotion, identify the production StoreSync database and migrator role through the provider's secret controls, confirm a durable backup and tested recovery target, inspect `public.schema_migrations` for migration 053 and the current branch's 054 and 055, and run the canonical one-shot migration job with the migrator role if required. With the runtime `DATABASE_URL`, run `npm run verify:migrations` from the built backend: it is read-only and fails on any missing, changed, or unexpected migration ID/checksum. Then remove the release-job and bootstrap secrets from the web service, confirm `RUN_DEPLOY_MIGRATIONS_ON_START` is not true, run `npm run verify:database-role`, and deploy a reviewed backend image. Observe the new instance's `/api/health/ready` response and structured warnings until stable. Keep website checkout closed throughout. Do not treat the connected `pasalho-lite` Neon schema as this database.

## Backup and rollback

Before each migration, `deployMigrate` runs `pg_dump --format=custom` into an explicit `DATABASE_BACKUP_DIR` in production and validates the resulting archive list before applying SQL. The full-stack CI gate also dumps the seeded disposable QA database, restores it into a separate database, and compares its migration checksums and operational row counts. This proves the QA archive can be restored; it does not replace a production-equivalent recovery drill. Mount the production backup directory on durable storage and test a real restore to a separate database. To restore a backup, stop application writes, create a clean target database, run `pg_restore --clean --if-exists`, validate `/api/health/ready`, then redeploy the previously known-good image tag. Never roll back application code across an already-applied incompatible migration without restoring the database backup.

## Health and observability

`/api/health/live` is dependency-free liveness. `/api/health/ready` checks database connectivity, the current migration, and Redis; `/api/health/db` checks connectivity. `/api/health/integrations` is available only outside production. The Dockerfile health check uses liveness, while the Compose and Render service health checks use readiness. The stacked diagnostics change logs bounded, non-secret readiness check states on failure. Production logger entries are JSON with level, message, timestamp, and context. CI publishes immutable image tags based on the commit SHA.

## Incident checks

For migration failure, keep the failed container stopped, retain the backup, inspect the migration error, and restore only after approval. For database or Redis degradation, remove the instance from traffic and use readiness plus logs. For queue/payment/notification/inventory failures, preserve source records and event IDs; replay only through the existing idempotent worker paths.
