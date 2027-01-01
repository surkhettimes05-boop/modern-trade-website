import { NextRequest, NextResponse } from "next/server";
import { addProxyClientIdentity } from "@/lib/proxyClientIdentity";
import { proxyRequestHeaders } from "@/lib/proxyHeaders";
import { requireServerApiUrl, upstreamTimeoutMs } from "@/lib/serverApiUrl";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(slug)) {
    return NextResponse.json({ error: "Creator referral is unavailable" }, { status: 404 });
  }
  try {
    const target = new URL(`/api/public/creators/${slug}/visit`, requireServerApiUrl());
    const founder = request.nextUrl.searchParams.get("next") === "/founding-1000";
    // Drop marketing parameters and duplicate redirect targets for this campaign.
    target.search = founder ? "?next=/founding-1000" : request.nextUrl.search;
    const headers = proxyRequestHeaders(request.headers);
    addProxyClientIdentity(request.headers, headers);
    const upstream = await fetch(target, {
      headers,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(upstreamTimeoutMs())]),
    });
    const location = upstream.headers.get("location");
    if (!upstream.status.toString().startsWith("3") || !location) {
      return NextResponse.json({ error: "Creator referral is unavailable" }, { status: upstream.status === 404 ? 404 : 503 });
    }
    // Keep the customer on the current website origin even when the backend
    // supplies an absolute redirect to its configured production URL.
    const upstreamDestination = new URL(location, target);
    const destination = new URL(`${upstreamDestination.pathname}${upstreamDestination.search}`, request.url);
    if (destination.origin !== request.nextUrl.origin ||
        (founder && (destination.pathname !== "/founding-1000" || destination.search))) {
      return NextResponse.json({ error: "Unexpected referral destination" }, { status: 502 });
    }
    const response = NextResponse.redirect(destination, 307);
    response.headers.set("cache-control", "no-store");
    for (const cookie of upstream.headers.getSetCookie()) {
      response.headers.append("set-cookie", cookie);
    }
    return response;
  } catch {
    return NextResponse.json({ error: "Creator referral is temporarily unavailable" }, { status: 503 });
  }
}
