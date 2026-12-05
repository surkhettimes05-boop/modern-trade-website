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

Production requires the core secrets validated by the application. `DEFAULT_MAP_PROVIDER` is empty by default; optional providers and electronic payments remain fail-closed. Use separate `storesync_app` runtime and `storesync_migrator` migration roles. Give the migration connection only to a one-shot release job with a durable backup destination; do not rely on the web-service startup command to apply migrations. `RUN_DEPLOY_MIGRATIONS_ON_START` defaults to `false` in the Docker image.

## Current Render rollout gate

The 2026-12-04 main deployment of `36aaebf` built but failed readiness; Render kept the previous revision live. The failed instance logged repeated 503 responses without the check body, so the exact dependency failure remains unproven. It connected to Redis, logged no query or Redis health error during the sampled rollout, and stayed far below its memory limit. A missing migration 053 is the leading inference, not a diagnosis. Before another promotion, identify the production StoreSync database and migrator role through the provider's secret controls, confirm a durable backup and tested recovery target, inspect `public.schema_migrations` for migration 053 and the current branch's 054, and run the canonical one-shot migration job with the migrator role if required. Verify the migration manifest/checksums and the runtime role, then deploy a reviewed backend image and observe the new instance's `/api/health/ready` response and structured warnings until stable. Keep website checkout closed throughout. Do not treat the connected `pasalho-lite` Neon schema as this database.

## Backup and rollback

Before each migration, `deployMigrate` runs `pg_dump --format=custom` into `DATABASE_BACKUP_DIR` (default `/var/backups/storesync`). Preserve that directory on durable storage. To restore a backup, stop application writes, create a clean target database, run `pg_restore --clean --if-exists`, validate `/api/health/ready`, then redeploy the previously known-good image tag. Never roll back application code across an already-applied incompatible migration without restoring the database backup.

## Health and observability

`/api/health/live` is dependency-free liveness. `/api/health/ready` checks database connectivity, the current migration, and Redis; `/api/health/db` checks connectivity. `/api/health/integrations` is available only outside production. The Dockerfile health check uses liveness, while the Compose and Render service health checks use readiness. The stacked diagnostics change logs bounded, non-secret readiness check states on failure. Production logger entries are JSON with level, message, timestamp, and context. CI publishes immutable image tags based on the commit SHA.

## Incident checks

For migration failure, keep the failed container stopped, retain the backup, inspect the migration error, and restore only after approval. For database or Redis degradation, remove the instance from traffic and use readiness plus logs. For queue/payment/notification/inventory failures, preserve source records and event IDs; replay only through the existing idempotent worker paths.
