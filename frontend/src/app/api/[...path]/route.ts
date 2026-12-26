import { addProxyClientIdentity } from "@/lib/proxyClientIdentity";
import { NextRequest, NextResponse } from "next/server";
import { requireServerApiUrl, upstreamTimeoutMs } from "@/lib/serverApiUrl";
import {
  ProxyPayloadTooLargeError,
  readBoundedProxyBody,
} from "@/lib/proxyRequestBody";
import {
  proxyRequestHeaders,
  proxyResponseHeaders,
} from "@/lib/proxyHeaders";

function unavailableResponse() {
  return NextResponse.json({ error: "Backend service is temporarily unavailable" }, { status: 503 });
}

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path: pathParts } = await context.params;
  const path = pathParts.map(encodeURIComponent).join("/");
  if (process.env.NEXT_PUBLIC_PRELAUNCH_LOCK === "true" &&
      path.replace(/\/+$/, "").toLowerCase() === "admin/checkout-control" &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    return NextResponse.json({ error: "Checkout is locked for pre-launch." },
      { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  let target: URL;
  try {
    target = new URL(`/api/${path}`, requireServerApiUrl());
    target.search = request.nextUrl.search;
  } catch {
    return NextResponse.json({ error: "Backend service is not configured" }, { status: 500 });
  }

  const requestHeaders = proxyRequestHeaders(request.headers);
  try { addProxyClientIdentity(request.headers, requestHeaders); } catch {
    return NextResponse.json({ error: "Proxy identity is not configured" }, { status: 503 });
  }

  let requestBody: ArrayBuffer | undefined;
  try {
    const importBodyLimit =
      path === "admin/products/import/preview" ||
      path === "admin/products/import/commit" ||
      path === "admin/products/image-upload" ||
      path === "admin/categories/image-upload"
        ? 5 * 1024 * 1024
        : undefined;
    requestBody = await readBoundedProxyBody(request, importBodyLimit);
  } catch (error) {
    if (error instanceof ProxyPayloadTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: 413 });
    }
    return NextResponse.json({ error: "Request body could not be read" }, { status: 400 });
  }

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers: requestHeaders,
      body: requestBody,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.any([
        request.signal,
        AbortSignal.timeout(upstreamTimeoutMs()),
      ]),
    });

    const contentType = upstream.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { error: "Backend returned a non-JSON response; check the Vercel API_URL configuration" },
        { status: 502 },
      );
    }

    const responseHeaders = proxyResponseHeaders(upstream.headers);
    const response = new NextResponse(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });

    for (const cookie of upstream.headers.getSetCookie()) {
      response.headers.append("set-cookie", cookie);
    }

    return response;
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return NextResponse.json(
        { error: "Backend service timed out" },
        { status: 504 },
      );
    }
    return unavailableResponse();
  }
}

export const dynamic = "force-dynamic";
export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
