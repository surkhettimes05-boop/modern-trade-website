import { afterEach, beforeAll, afterAll, describe, expect, it, jest } from "@jest/globals";
import Fastify from "fastify";
import type { QueryResult } from "pg";
import * as database from "../../database/connection.js";
import { redisService } from "../../services/redisService.js";
import { healthRoutes } from "../health.js";

const result = (rows: Record<string, unknown>[] = []): QueryResult => ({
  command: "SELECT",
  rowCount: rows.length,
  oid: 0,
  fields: [],
  rows,
});

describe("readiness failure diagnostics", () => {
  const app = Fastify({ logger: false });

  beforeAll(async () => {
    await app.register(healthRoutes, { prefix: "/api/health" });
    await app.ready();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });
  afterAll(async () => app.close());

  it("identifies a database connection failure", async () => {
    jest.spyOn(database, "query").mockRejectedValue(new Error("connection unavailable"));
    const response = await app.inject({ method: "GET", url: "/api/health/ready" });
    expect(response.statusCode).toBe(503);
    expect(response.json().checks).toEqual({ database: "failed", migrations: "unknown", redis: "unknown" });
  });

  it("distinguishes an unreadable migration ledger from a database outage", async () => {
    jest.spyOn(database, "query").mockImplementation(async (sql) => {
      if (sql === "SELECT 1") return result();
      throw new Error("schema_migrations unavailable");
    });
    const response = await app.inject({ method: "GET", url: "/api/health/ready" });
    expect(response.statusCode).toBe(503);
    expect(response.json().checks).toEqual({ database: "ok", migrations: "failed", redis: "unknown" });
  });

  it("reports an unapplied migration separately", async () => {
    jest.spyOn(database, "query").mockImplementation(async (sql) =>
      sql === "SELECT 1" ? result() : result([{ current: false }]),
    );
    const response = await app.inject({ method: "GET", url: "/api/health/ready" });
    expect(response.statusCode).toBe(503);
    expect(response.json().checks).toEqual({ database: "ok", migrations: "outdated", redis: "unknown" });
  });

  it("reports Redis failure without marking the database failed", async () => {
    jest.spyOn(database, "query").mockImplementation(async (sql) =>
      sql === "SELECT 1" ? result() : result([{ current: true }]),
    );
    jest.spyOn(redisService, "healthCheck").mockRejectedValue(new Error("Redis unavailable"));
    const response = await app.inject({ method: "GET", url: "/api/health/ready" });
    expect(response.statusCode).toBe(503);
    expect(response.json().checks).toEqual({ database: "ok", migrations: "current", redis: "failed" });
  });

  it("returns ready after the dependencies recover", async () => {
    jest.spyOn(database, "query").mockImplementation(async (sql) =>
      sql === "SELECT 1" ? result() : result([{ current: true }]),
    );
    jest.spyOn(redisService, "healthCheck").mockResolvedValue(true);
    const response = await app.inject({ method: "GET", url: "/api/health/ready" });
    expect(response.statusCode).toBe(200);
    expect(response.json().checks).toEqual({ database: "ok", migrations: "current", redis: "ok" });
  });
});
