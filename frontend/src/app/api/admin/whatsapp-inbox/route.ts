import { neon } from "@neondatabase/serverless";
import { requireServerApiUrl } from "@/lib/serverApiUrl";
import { proxyRequestHeaders } from "@/lib/proxyHeaders";

export const dynamic = "force-dynamic";
function reply(status: number, data: object) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" } });
}

export async function GET(request: Request) {
  try {
    const session = await fetch(new URL("/api/operations-auth/session", requireServerApiUrl()), {
      headers: proxyRequestHeaders(request.headers), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (session.status === 401 || session.status === 403) return reply(401, { error: "Sign in required" });
    if (!session.ok) return reply(503, { error: "Session unavailable" });
    const staff = await session.json();
    if (staff.authenticated !== true || !staff.user?.id || staff.scope?.type !== "GLOBAL" ||
      !(staff.role?.key === "platform_admin" || (Array.isArray(staff.capabilities) && staff.capabilities.includes("system.manage")))) {
      return reply(403, { error: "Global administrator required" });
    }
    const url = process.env.PASALHO_INBOX_READ_URL;
    if (!url) return reply(503, { error: "Inbox connection pending" });
    const sql = neon(url, { fetchOptions: { cache: "no-store", signal: AbortSignal.timeout(12000) } });
    const rows = await sql`SELECT kind, reference, received_at, summary FROM public.inbox
      WHERE received_at >= now() - interval '30 days' ORDER BY received_at DESC LIMIT 100`;
    return reply(200, { items: rows });
  } catch {
    return reply(503, { error: "Inbox unavailable" });
  }
}
