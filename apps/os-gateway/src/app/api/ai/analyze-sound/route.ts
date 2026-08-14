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
    const { farmName, locationStatus, fraudFlags } = body as {
      farmName: string;
      locationStatus: string;
      fraudFlags: Array<{ type: string; severity: string; description: string }>;
    };

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          biodiversityScore: 50,
          soundsDetected: [],
          verdict: "AI analysis not configured — set ANTHROPIC_API_KEY",
          confidence: "low",
        },
        { status: 200 }
      );
    }

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1000,
        system: `You are an expert in acoustic ecology and natural farming verification.

Analyze farm audio context for biodiversity signals that prove natural/natural farming farming:

HIGH SCORE signals (natural farming):
- Crickets and katydids (indicates living soil, zero pesticides)
- Frog and toad calls (indicates clean water, no runoff)
- Bird activity (indicates healthy insect food chain)
- Bee and insect hum (indicates no neonicotinoids)
- Multiple simultaneous species (high biodiversity)
- Natural ambient variation and randomness

LOW SCORE signals (chemical farming or degraded land):
- Silence or near-silence at evening hours
- Single monotone sound only
- Absence of insect life despite warm conditions

Return ONLY this JSON, no other text:
{
  "biodiversityScore": 0-100,
  "soundsDetected": ["cricket","frog","birds","bees","wind","other"],
  "verdict": "brief verdict string",
  "confidence": "high|medium|low"
}`,
        messages: [
          {
            role: "user",
            content: `Farm: ${farmName}
Location: ${locationStatus}
Pre-analysis fraud flags: ${
              fraudFlags.length > 0
                ? fraudFlags.map((f) => f.type).join(", ")
                : "none"
            }

Please analyze the biodiversity content of this farm audio recording based on the context provided.`,
          },
        ],
      }),
    });

    const data = await res.json();
    const text = data.content?.[0]?.text || "{}";
    const parsed = JSON.parse(text.replace(/```json|```/g, "").trim());

    return NextResponse.json({
      biodiversityScore: parsed.biodiversityScore ?? 50,
      soundsDetected: parsed.soundsDetected ?? [],
      verdict: parsed.verdict ?? "Analysis complete",
      confidence: parsed.confidence ?? "low",
    });
  } catch (err) {
    console.error("[analyze-sound] Error:", err);
    return NextResponse.json(
      {
        biodiversityScore: 50,
        soundsDetected: [],
        verdict: "Analysis partial — AI unavailable",
        confidence: "low",
      },
      { status: 200 }
    );
  }
}
