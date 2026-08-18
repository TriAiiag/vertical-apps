import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security/route-guards";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";

export async function POST(request: NextRequest) {
  try {
    const unauthorized = await requireAdminSession(request);
    if (unauthorized) return unauthorized;

    const ip = getClientIP(request);
    const isLimited = await checkRateLimit(ip, 'ai_routes_ip', 10, 60 * 1000);
    if (isLimited) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    }

    const body = await request.json();
    const apiKey = process.env.ANTHROPIC_API_KEY;

    if (!apiKey) {
      console.warn("[Anthropic Proxy] ANTHROPIC_API_KEY not set.");
      return NextResponse.json({ error: "API key not configured" }, { status: 500 });
    }

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      console.error("[Anthropic Proxy] Error from Anthropic:", res.status, text);
      return NextResponse.json({ error: "Anthropic API error", details: text }, { status: res.status });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (err) {
    console.error("[Anthropic Proxy] Internal Error:", err);
    return NextResponse.json({ error: "Internal proxy error" }, { status: 500 });
  }
}
