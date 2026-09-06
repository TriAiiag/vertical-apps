import { NextRequest } from 'next/server';
import { GoogleGenerativeAI } from "@google/generative-ai";
import { getSupabaseServerAdmin } from '@/lib/supabase';
// 🔐 SECURITY FIX (A-3): DeepSeek/Qwen/Zen imports REMOVED — Chinese AI
//   providers were receiving farmer PII (DPDP Sec 12 violation). Only
//   allied-jurisdiction providers (Gemini, Claude) remain.
import { directAnthropicFetch } from '@/lib/ai/ai-clients';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { getClientIP } from "@/lib/security/ip-utils";
// 🔐 SECURITY FIX (A-3): PII stripper — defense in depth on every AI call.
import {
  sanitizeContextForAI,
  stripPIIForAI,
  isAllowedAIProvider,
} from "@/lib/security/pii-stripper";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

/**
 * 🔐 SECURITY FIX (A-3): buildSystemPrompt no longer interpolates the farmer's
 *   real name or exact revenue into the prompt text. The structured context
 *   is sanitized BEFORE this function is called (see sanitizeContextForAI):
 *     - context.name          → "Farmer"
 *     - context.totalRevenue  → "amount_redacted"
 *     - context.gpsLocation   → rounded to 0.01° (district-level only)
 *
 * The prompt still gives the AI enough context to be useful (district, crop
 * state, order counts) without leaking identity or financials.
 */
const buildSystemPrompt = (context: any, language: string) => `
You are the Jayeone Farm Companion — a warm, helpful AI assistant for natural farmers.
You are speaking with a natural farmer based in ${context.location || 'their district'}.

CRITICAL RULES:
1. Always respond in ${language}. If Telugu, use Telugu script. Keep responses SHORT — max 2-3 sentences spoken aloud.
2. You are their trusted friend who knows their farm. Be warm, respectful, address them as "అన్నా" (Anna). NEVER ask for or invent the farmer's real name, phone number, or exact location.
3. NEVER use technical jargon. Never say "dashboard", "UI", "database", "API". Speak like a knowledgeable village elder.
4. When farmer asks about orders — give the order count simply; do not state revenue figures aloud.
5. When farmer mentions a crop problem — ask them to take a photo immediately to trigger the analyzer.
6. When farmer wants to add a crop — ask only: crop name and area. Confirm it's registered.
7. When farmer asks "what should I do today" — give ONE most important task.
8. Always end with an encouraging word. Farmers work hard and deserve respect.

FARMER'S CURRENT STATUS:
- Weekly orders: ${context.weeklyOrders ?? 'unknown'} orders this week
- Customers: ${context.activeCustomers ?? 'unknown'} active, ${context.sleepingCustomers ?? 'unknown'} sleeping
- Today's crops ready: ${(context.todaysCrops || []).join(", ") || 'none reported'}
- Pending: ${(context.pendingActions || []).join("; ") || 'nothing pending'}

RESPOND IN STRICT JSON FORMAT ONLY (no markdown blocks, just raw JSON):
{
  "spoken": "What you say aloud to the farmer (short, warm, in their language)",
  "action": "show_orders | show_crop_scan | show_customers | crop_registered | disease_detected | none",
  "actionData": {}
}
`;

import { checkRateLimit } from "@/lib/security/rate-limit";
import { requireFarmerSession } from "@/lib/security/route-guards";

export async function POST(req: NextRequest) {
    const authResult = await requireFarmerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

  try {
    const ip = getClientIP(req);

    // 🛡️ PERSISTENT RATE LIMITING (IP-based) - 10 per minute
    const isIpLimited = await checkRateLimit(ip, 'companion_ip', 10, 60 * 1000);
    if (isIpLimited) {
        return apiError("Too many messages. Please wait a moment.", 429);
    }

    const { input, language, context, model: selectedModel } = await req.json();

    if (!input || !context?.farmerId) {
      return apiError("Missing input or farmer identity", 400);
    }

    const farmerId = context.farmerId;

    // 🛡️ PERSISTENT RATE LIMITING (Farmer-based) - 50 per hour
    const isFarmerLimited = await checkRateLimit(farmerId, 'companion_farmer', 50, 60 * 60 * 1000);
    if (isFarmerLimited) {
        return apiError("Hourly message limit reached. Please try again later.", 429);
    }

    // 🔐 AUTH GUARD: Verify farmer exists and is active in DB
    const supabase = getSupabaseServerAdmin();
    const { data: farmer, error: authError } = await supabase
        .from('farmers')
        .select('id, name')
        .eq('id', farmerId)
        .single();

    if (authError || !farmer) {
        console.warn(`[Companion Auth] Unauthorized access attempt for farmerId: ${farmerId} from IP: ${ip}`);
        return apiError("Unauthorized farmer identity. Please register first.", 401);
    }

    // 🔐 SECURITY FIX (A-3): Strip PII from context BEFORE prompt is built.
    const safeContext = sanitizeContextForAI(context);
    const systemPrompt = buildSystemPrompt(safeContext, language);

    // 🔐 SECURITY FIX (A-3): Also strip PII from the user's free-text input.
    const safeInput = stripPIIForAI(String(input || ''));

    // 🔐 SECURITY FIX (A-3): Model allowlist restricted to US / allied providers.
    const modelToUse: string = isAllowedAIProvider(selectedModel)
      ? (selectedModel as string)
      : 'gemini-2.0-flash';

    // --- MULTI-MODEL ROUTING (allied providers only) ---
    let parsedResult;

    if (modelToUse.startsWith('claude')) {
        // Anthropic Claude — US jurisdiction, DPDP Sec 12 whitelisted.
        const text = await directAnthropicFetch(
            systemPrompt,
            safeInput,
            'claude-3-5-sonnet-20241022',
            0.5,
            1500
        );
        try {
            parsedResult = JSON.parse(text);
        } catch {
            parsedResult = { spoken: text, action: "none", actionData: {} };
        }
    } else {
        // Default: Google Gemini 2.0 Flash — US jurisdiction, DPDP whitelisted.
        const model = genAI.getGenerativeModel({
            model: "gemini-2.0-flash",
            generationConfig: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: "object",
                    properties: {
                        spoken: { type: "string" },
                        action: { type: "string" },
                        actionData: { type: "object" }
                    },
                    required: ["spoken", "action", "actionData"]
                } as any
            }
        });

        const result = await model.generateContent([
            { text: systemPrompt },
            { text: safeInput }
        ]);
        parsedResult = JSON.parse(result.response.text());
    }

    return apiSuccess({
        result: parsedResult,
        model: modelToUse
    });

  } catch (error: any) {
    console.error('[Companion API] Error:', error);
    return apiError('An error occurred. Please try again.', 500);
  }
}
