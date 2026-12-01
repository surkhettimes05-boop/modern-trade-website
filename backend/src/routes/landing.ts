import type { FastifyInstance } from "fastify";

export async function landingRoutes(fastify: FastifyInstance) {
  fastify.get("/", { config: { rateLimit: false } }, async (_request, reply) => {
    const readiness = await fastify.inject({ method: "GET", url: "/api/health/ready" });
    const available = readiness.statusCode === 200;
    const status = available ? "Operational" : "Temporarily unavailable";
    reply.header("Cache-Control", "no-store");
    reply.type("text/html; charset=utf-8");
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PASALHO API Server</title><link rel="icon" href="https://modern-trade-website-vwqm-nine.vercel.app/favicon.ico"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#103d2b;color:#fff9e9;font:16px/1.5 system-ui,sans-serif}.card{width:min(90vw,440px);padding:40px;border-radius:20px;background:#fff9e9;color:#103d2b;text-align:center;box-shadow:0 20px 60px #092b1f}.card img{width:112px;height:112px;object-fit:contain}.card h1{margin:16px 0 8px;font-size:29px}.status{font-weight:700;color:${available ? "#075d43" : "#9b392d"}}a{color:#075d43;font-weight:700}</style></head><body><main class="card"><img src="https://modern-trade-website-vwqm-nine.vercel.app/pasalho-icon-192.png" alt="PASALHO logo" width="112" height="112"><h1>PASALHO API Server</h1><p>Service status: <span class="status">${status}</span></p><p><a href="https://modern-trade-website-vwqm-nine.vercel.app/">Visit the official PASALHO website</a></p></main></body></html>`;
  });
}
