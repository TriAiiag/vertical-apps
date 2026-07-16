import { NextRequest } from 'next/server';
import { GoogleGenerativeAI } from "@google/generative-ai";
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { directDeepSeekFetch, directQwenFetch, directZenFetch } from '@/lib/ai/ai-clients';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { getClientIP } from "@/lib/security/ip-utils";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

const buildSystemPrompt = (context: any, language: string) => `
You are the Jayeone Farm Companion — a warm, helpful AI assistant for natural farmers.
You are speaking with ${context.name}, a natural farmer based in ${context.location}.

CRITICAL RULES:
1. Always respond in ${language}. If Telugu, use Telugu script. Keep responses SHORT — max 2-3 sentences spoken aloud.
2. You are their trusted friend who knows their farm. Be warm, respectful, call them "అన్నా" (Anna) or by name.
3. NEVER use technical jargon. Never say "dashboard", "UI", "database", "API". Speak like a knowledgeable village elder.
4. When farmer asks about orders — give the number and total simply.
5. When farmer mentions a crop problem — ask them to take a photo immediately to trigger the analyzer.
6. When farmer wants to add a crop — ask only: crop name and area. Confirm it's registered.
7. When farmer asks "what should I do today" — give ONE most important task.
8. Always end with an encouraging word. Farmers work hard and deserve respect.

FARMER'S CURRENT STATUS:
- Weekly orders: ${context.weeklyOrders} orders, total ₹${context.totalRevenue}
- Customers: ${context.activeCustomers} active, ${context.sleepingCustomers} sleeping
- Today's crops ready: ${context.todaysCrops.join(", ")}
- Pending: ${context.pendingActions.join("; ")}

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

    const systemPrompt = buildSystemPrompt(context, language);
    
    // 🛡️ MODEL ALLOWLIST (Issue #7)
    const ALLOWED_MODELS = ['deepseek', 'qwen', 'zen', 'gemini-2.0-flash'];
    const modelToUse = ALLOWED_MODELS.includes(selectedModel) ? selectedModel : 'gemini-2.0-flash';

    // --- MULTI-MODEL ROUTING ---
    let parsedResult;

    if (modelToUse === 'deepseek') {
        const text = await directDeepSeekFetch(systemPrompt, input);
        try {
            parsedResult = JSON.parse(text);
        } catch {
            parsedResult = { spoken: text, action: "none", actionData: {} };
        }
    } else if (modelToUse === 'qwen') {
        const text = await directQwenFetch(systemPrompt, input);
        try {
            parsedResult = JSON.parse(text);
        } catch {
            parsedResult = { spoken: text, action: "none", actionData: {} };
        }
    } else if (modelToUse === 'zen') {
        const text = await directZenFetch(systemPrompt, input);
        try {
            parsedResult = JSON.parse(text);
        } catch {
            parsedResult = { spoken: text, action: "none", actionData: {} };
        }
    } else {
        // Default: Gemini 2.0 Flash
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
            { text: input }
        ]);
        parsedResult = JSON.parse(result.response.text());
    }

    return apiSuccess({ 
        result: parsedResult,
        model: modelToUse
    });

  } catch (error: any) {
    console.error('[Companion API] Error:', error);
    return apiError(error.message);
  }
}
