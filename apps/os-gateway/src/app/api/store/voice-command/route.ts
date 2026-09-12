import { NextRequest } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { getClientIP } from "@/lib/security/ip-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";

/**
 * POST /api/store/voice-command — M-3 Telugu voice cart (issue #44).
 *
 * Parses ONE spoken storefront command ("రెండు కిలో టమాటా కావాలి" / "add 2kg
 * tomatoes" / "ఆర్డర్ చేయి" / "confirm order") against the catalog the client
 * can currently see, into a strict-JSON cart action.
 *
 * Provider pattern mirrors /api/companion/chat exactly (Gemini 2.0 Flash,
 * responseMimeType JSON + responseSchema, GEMINI_API_KEY) — zero new
 * dependencies, zero new secrets.
 *
 * Security posture:
 * - Rate-limited per IP (20/min) via the shared checkRateLimit limiter.
 * - Payload is PII-free by construction: transcript + product id/name/unit.
 *   Catalog capped at 24 entries (the storefront page fetch limit) and every
 *   string length-bounded.
 * - FAIL-CLOSED: any model outage or malformed model output degrades to
 *   action "none" + a spoken retry line — never a half-parsed cart write.
 * - Model output re-validated server-side: action allowlist, product_id must
 *   exist in the submitted catalog, quantity bounded (0 < q <= 1000).
 */

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

const MAX_CATALOG = 24; // matches the storefront page fetch limit
const MAX_TRANSCRIPT = 500;
const MAX_NAME = 120;
const MAX_UNIT = 16;
const MAX_SPOKEN = 300;
const MAX_QUANTITY = 1000;
const ALLOWED_ACTIONS = ["add_item", "confirm_order", "none"] as const;
type ParsedAction = (typeof ALLOWED_ACTIONS)[number];

interface CatalogEntry {
  id: string;
  name: string;
  unit: string;
}

interface VoiceCommandResult {
  action: ParsedAction;
  product_id: string | null;
  quantity: number | null;
  spoken: string;
}

const failClosed = (spoken: string): VoiceCommandResult => ({
  action: "none",
  product_id: null,
  quantity: null,
  spoken,
});

const RETRY_SPOKEN =
  "అర్థం కాలేదు, దయచేసి మళ్ళీ చెప్పండి. (Didn't catch that — please say it again.)";
const NOT_FOUND_SPOKEN =
  "ఆ ఉత్పత్తి దొరకలేదు — పేరు మళ్ళీ చెప్పండి. (Product not found — please say the name again.)";

function buildPrompt(catalog: CatalogEntry[]): string {
  const catalogLines = catalog
    .map((p) => `${p.id} | ${p.name} | ${p.unit}`)
    .join("\n");

  return `You parse one spoken shopping command from an Indian natural-farming storefront customer (Telugu-first pilot: transcripts may be Telugu script, Telugu transliterated in Latin script, or English) into a strict JSON cart action.

Available catalog (id | name | unit):
${catalogLines}

Rules:
1. Match the requested product to exactly ONE catalog entry by name similarity across languages/scripts (e.g. "టమాటా" / "tamaata" / "tomatoes" all match a catalog "Tomato"). If there is no confident match, action must be "none" with product_id null.
2. quantity: only meaningful for add_item — a positive number in the product's OWN unit (default 1; "రెండు కిలోలు" / "2 kilos" / "two" → 2). The cart applies its own quantity steps; quantity is advisory.
3. confirm_order: the customer asks to place / confirm / submit the order or go to checkout ("ఆర్డర్ చేయి", "order cheyyi", "place the order", "checkout").
4. spoken: ONE short sentence confirming what you did, in the SAME language as the transcript (Telugu script when the transcript is Telugu). Never invent products, prices, or totals.
5. Anything else (questions, chatter, off-topic) → action "none".
6. Respond with raw JSON only — no markdown fences.

Output JSON shape:
{"action":"add_item|confirm_order|none","product_id":"<catalog id or null>","quantity":<number or null>,"spoken":"..."}`;
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIP(req as unknown as NextRequest);

    // 🛡️ Rate limit: 20 voice commands / minute / IP (shared limiter).
    const isLimited = await checkRateLimit(ip, "voice_cmd_ip", 20, 60 * 1000);
    if (isLimited) {
      return apiError("Too many voice commands. Please wait a moment.", 429);
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("Invalid request body", 400);
    }
    const { transcript, catalog } = body as {
      transcript?: unknown;
      catalog?: unknown;
    };

    if (typeof transcript !== "string" || !transcript.trim()) {
      return apiError("Missing transcript", 400);
    }
    if (transcript.length > MAX_TRANSCRIPT) {
      return apiError("Transcript too long", 400);
    }
    if (!Array.isArray(catalog)) {
      return apiError("Missing catalog", 400);
    }

    // Sanitize the catalog: only well-formed entries, hard-capped at 24,
    // every string length-bounded. Non-string ids/names are dropped.
    const safeCatalog: CatalogEntry[] = catalog
      .filter(
        (p): p is { id: string; name: string; unit?: string } =>
          !!p &&
          typeof (p as any)?.id === "string" &&
          typeof (p as any)?.name === "string"
      )
      .slice(0, MAX_CATALOG)
      .map((p) => ({
        id: p.id,
        name: p.name.slice(0, MAX_NAME),
        unit: typeof p.unit === "string" ? p.unit.slice(0, MAX_UNIT) : "kg",
      }));

    // --- Model parse (fail-closed) ---
    let raw: any;
    try {
      const model = genAI.getGenerativeModel({
        model: "gemini-2.0-flash",
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "object",
            properties: {
              action: { type: "string" },
              product_id: { type: "string" },
              quantity: { type: "number" },
              spoken: { type: "string" },
            },
            required: ["action", "product_id", "quantity", "spoken"],
          } as any,
        },
      });

      const result = await model.generateContent([
        { text: buildPrompt(safeCatalog) },
        { text: transcript.slice(0, MAX_TRANSCRIPT) },
      ]);
      raw = JSON.parse(result.response.text());
    } catch (modelError) {
      // Model outage / non-JSON output → degrade to "none", never half-parse.
      console.error("[VoiceCommand API] Model parse failed:", modelError);
      return apiSuccess({ result: failClosed(RETRY_SPOKEN) });
    }

    // --- Server-side re-validation of the model output ---
    const action: ParsedAction = ALLOWED_ACTIONS.includes(raw?.action)
      ? raw.action
      : "none";
    const productId =
      typeof raw?.product_id === "string" &&
      safeCatalog.some((p) => p.id === raw.product_id)
        ? raw.product_id
        : null;
    const quantity =
      typeof raw?.quantity === "number" &&
      Number.isFinite(raw.quantity) &&
      raw.quantity > 0 &&
      raw.quantity <= MAX_QUANTITY
        ? raw.quantity
        : null;
    const spoken =
      typeof raw?.spoken === "string" && raw.spoken.trim()
        ? raw.spoken.trim().slice(0, MAX_SPOKEN)
        : "";

    if (action === "add_item" && !productId) {
      // Model named something not in the submitted catalog → fail closed.
      return apiSuccess({ result: failClosed(NOT_FOUND_SPOKEN) });
    }

    const result: VoiceCommandResult = {
      action,
      product_id: action === "add_item" ? productId : null,
      quantity: action === "add_item" ? quantity : null,
      spoken: spoken || RETRY_SPOKEN,
    };
    return apiSuccess({ result });
  } catch (error: any) {
    console.error("[VoiceCommand API] Error:", error);
    return apiError("Voice command failed. Please try again.", 500);
  }
}
