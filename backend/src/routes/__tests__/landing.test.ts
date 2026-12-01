import Fastify from "fastify";
import { landingRoutes } from "../landing.js";

describe("PASALHO API landing page", () => {
  for (const [readinessCode, label] of [[200, "Operational"], [503, "Temporarily unavailable"]] as const) {
    it(`reflects readiness ${readinessCode} without changing the health response`, async () => {
      const app = Fastify();
      app.get("/api/health/ready", async (_request, reply) => reply.code(readinessCode).send({ status: readinessCode === 200 ? "ready" : "not_ready" }));
      await app.register(landingRoutes);
      const landing = await app.inject({ method: "GET", url: "/" });
      expect(landing.statusCode).toBe(200);
      expect(landing.headers["content-type"]).toContain("text/html");
      expect(landing.headers["cache-control"]).toBe("no-store");
      expect(landing.body).toContain("PASALHO API Server");
      expect(landing.body).toContain(`Service status: <span class="status">${label}</span>`);
      expect(landing.body).toContain("pasalho-icon-192.png");
      const health = await app.inject({ method: "GET", url: "/api/health/ready" });
      expect(health.statusCode).toBe(readinessCode);
      expect(health.headers["content-type"]).toContain("application/json");
      await app.close();
    });
  }
});
