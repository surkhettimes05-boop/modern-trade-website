import { FastifyInstance, FastifyRequest } from "fastify";
import { getIntegrationSnapshot } from "../config/integrations.js";
import { redisService } from "../services/redisService.js";
import { LATEST_MIGRATION_ID } from "../database/migrationRunner.js";
import { isShuttingDown } from "../utils/lifecycle.js";

export async function healthRoutes(fastify: FastifyInstance) {
  let lastReadinessWarning: { signature: string; at: number } | null = null;
  const notReady = (request: FastifyRequest, checks: Record<string, string>) => {
    const signature = JSON.stringify(checks);
    const now = Date.now();
    if (
      !lastReadinessWarning ||
      lastReadinessWarning.signature !== signature ||
      now - lastReadinessWarning.at >= 60_000
    ) {
      request.log.warn(
        { checks, requiredMigration: LATEST_MIGRATION_ID },
        "Readiness check failed",
      );
      lastReadinessWarning = { signature, at: now };
    }
    return { status: "not_ready", checks };
  };
  const liveness = async () => {
    if (process.env.NODE_ENV === "production") return { status: "ok" };
    return {
      status: "ok",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || "development",
    };
  };
  fastify.get("/", { config: { rateLimit: false } }, liveness);
  fastify.get("/live", { config: { rateLimit: false } }, liveness);

  fastify.get("/db", { config: { rateLimit: false } }, async (_, reply) => {
    try {
      const { query } = await import("../database/connection.js");
      await query("SELECT 1");
      return {
        status: "ok",
        database: "connected",
      };
    } catch {
      reply.status(503);
      return {
        status: "error",
        database: "disconnected",
      };
    }
  });

  fastify.get("/integrations", { config: { rateLimit: false } }, async (_, reply) => {
    if (process.env.NODE_ENV === "production") {
      return reply.status(404).send({ error: "Not found" });
    }
    return { status: "ok", integrations: getIntegrationSnapshot() };
  });

  fastify.get("/ready", { config: { rateLimit: false } }, async (request, reply) => {
    if (isShuttingDown()) {
      reply.status(503);
      return { status: "not_ready", checks: { application: "shutting_down" } };
    }
    const database = await import("../database/connection.js").catch(() => null);
    if (!database) {
      reply.status(503);
      return notReady(request, { database: "failed", migrations: "unknown", redis: "unknown" });
    }
    try {
      await database.query("SELECT 1");
    } catch {
      reply.status(503);
      return notReady(request, { database: "failed", migrations: "unknown", redis: "unknown" });
    }
    let migrationCurrent: boolean;
    try {
      const migration = await database.query(
        "SELECT EXISTS (SELECT 1 FROM public.schema_migrations WHERE migration_id = $1) AS current",
        [LATEST_MIGRATION_ID],
      );
      migrationCurrent = Boolean(migration.rows[0]?.current);
    } catch {
      reply.status(503);
      return notReady(request, { database: "ok", migrations: "failed", redis: "unknown" });
    }
    if (!migrationCurrent) {
      reply.status(503);
      return notReady(request, { database: "ok", migrations: "outdated", redis: "unknown" });
    }
    const workerRuntime = process.env.CLOUDFLARE_WORKER === "true";
    let redisOk = workerRuntime;
    if (!workerRuntime) {
      try {
        redisOk = await redisService.healthCheck();
      } catch {
        redisOk = false;
      }
    }
    if (!redisOk) {
      reply.status(503);
      return notReady(request, { database: "ok", migrations: "current", redis: "failed" });
    }
    lastReadinessWarning = null;
    return {
      status: "ready",
      checks: {
        database: "ok",
        migrations: "current",
        redis: workerRuntime ? "not_required" : "ok",
      },
    };
  });
}
