import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
// 🔐 SECURITY FIX (A-3): DeepSeek + Qwen imports REMOVED — Chinese AI
//   providers were receiving farmer PII (DPDP Sec 12 violation).
//   Tier 2 fallback is now Anthropic Claude (US jurisdiction).
//   Tier 3 fallback is offline local wisdom (no PII leaves the server).
import { directAnthropicFetch } from '@/lib/ai/ai-clients';
import { getLocalHealingAdvice } from '@/lib/ai/local-wisdom';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { withRetry } from '@/lib/ai/ai-utils';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';
import { requireFarmerSession } from "@/lib/security/route-guards";
// 🔐 SECURITY FIX (A-3): PII stripper — applied to all free-text inputs and
//   GPS coordinates before any AI provider sees them.
import {
  stripPIIForAI,
  sanitizeContextForAI,
  roundGPSCoordinate,
} from "@/lib/security/pii-stripper";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

const remedySchema = z.object({
  immediate: z.string(),
  immediate_te: z.string(),
  preparation: z.string(),
  preparation_te: z.string(),
  application: z.string(),
  application_te: z.string(),
  followup_days: z.preprocess((val) => {
    if (typeof val === 'number') return val;
    if (typeof val === 'string') {
      const parsed = parseInt(val, 10);
      if (!isNaN(parsed)) return parsed;
    }
    return 7;
  }, z.number().default(7)),
  do_not: z.string(),
  do_not_te: z.string()
});

const diagnosisSchema = z.object({
  disease: z.string(),
  disease_te: z.string(),
  confidence: z.preprocess((val) => {
    if (typeof val === 'number') return val;
    if (typeof val === 'string') {
      const parsed = parseInt(val, 10);
      if (!isNaN(parsed)) return parsed;
    }
    return 60;
  }, z.number().min(0).max(100)),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  cause: z.string(),
  cause_te: z.string(),
  remedy: remedySchema,
  soil_connection: z.string(),
  prevention: z.string(),
  prevention_te: z.string(),
  escalate: z.boolean().default(false),
  escalate_reason: z.string().optional().default('')
});

async function runWithTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timeoutId: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`[Timeout] ${label} exceeded ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function POST(req: Request) {
    const authResult = await requireFarmerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

  try {
    const ip = getClientIP(req as any);
    const isLimited = await checkRateLimit(ip, 'diagnose', 10, 60 * 1000);
    if (isLimited) {
        return NextResponse.json({ success: false, error: 'Rate limit exceeded. Please try again later.' }, { status: 429 });
    }

    const { images, voiceNote, soilType, cropName, gpsLocation } = await req.json();

    // 🔐 SECURITY FIX (A-3): Sanitize free-text inputs BEFORE prompt assembly.
    const safeVoiceNote = stripPIIForAI(String(voiceNote || ''));
    const safeCropName = stripPIIForAI(String(cropName || ''));
    const safeSoilType = stripPIIForAI(String(soilType || ''));

    // 🔐 SECURITY FIX (A-3): Round GPS to district-level resolution (~1.1 km).
    const safeGps = sanitizeContextForAI({ gpsLocation: gpsLocation || {} })
      .gpsLocation as { lat?: number; lng?: number } | undefined;

    const systemPrompt = `You are a natural farming expert specializing in
Zero Budget Natural Farming (ZBNF) and Vrikshayurveda practices in Andhra Pradesh, India.
You are advising a natural farmer in their district.

ABSOLUTE RULES — never break these:
1. NEVER recommend any synthetic chemical, pesticide, or fertilizer
2. ONLY recommend: Neem, Jeevamrutha, Panchagavya, Dashaparni Ark,
   cow urine, buttermilk, garlic extract, chilli extract, soap solution
3. Always give remedy in BOTH Telugu and English
4. Give EXACT quantities — not "some neem" but "10ml neem oil per litre water"
5. Anantapur-region climate: hot semi-arid, black cotton soil, 550mm annual rainfall
6. Confidence score must be honest — do NOT inflate it (0 to 100)
7. If you are not sure, say so — escalate = true
8. NEVER ask for or refer to the farmer's name, phone, or exact location.

Respond ONLY in this exact JSON format, no extra text:
{
  "disease": "Disease name in English",
  "disease_te": "వ్యాధి పేరు తెలుగులో",
  "confidence": 85,
  "severity": "low|medium|high|critical",
  "cause": "Brief cause in one sentence",
  "cause_te": "కారణం తెలుగులో",
  "remedy": {
    "immediate": "What to do today in English",
    "immediate_te": "నేడే ఏమి చేయాలి",
    "preparation": "Exact preparation steps with quantities",
    "preparation_te": "తయారీ విధానం - ఖచ్చితమైన పరిమాణాలతో",
    "application": "When and how to apply",
    "application_te": "ఎప్పుడు, ఎలా వాడాలి",
    "followup_days": 7,
    "do_not": "What NOT to do",
    "do_not_te": "ఏమి చేయకూడదు"
  },
  "soil_connection": "How this relates to soil health",
  "prevention": "How to prevent naturally in future",
  "prevention_te": "భవిష్యత్తులో ఎలా నివారించాలి",
  "escalate": false,
  "escalate_reason": ""
}`;

    const inputData = `
Crop name: ${safeCropName || 'Unknown crop'}
Soil type: ${safeSoilType || 'Black cotton soil, Anantapur AP'}
Location (district-level only, rounded to 0.01°): ${
      safeGps?.lat !== undefined && safeGps?.lng !== undefined
        ? `${safeGps.lat}, ${safeGps.lng}`
        : 'Anantapur, Andhra Pradesh'
    }
Farmer voice note details: ${safeVoiceNote || 'None'}
`;

    let diagnosis: any = null;
    let modelUsed = 'unknown';

    // ─── TIER 1: GEMINI 1.5 FLASH (Primary — US provider, DPDP-whitelisted) ───
    try {
      console.warn("[Diagnose API] Attempting Tier 1: Gemini 1.5 Flash");
      const model = genAI.getGenerativeModel({
        model: 'gemini-1.5-flash',
        generationConfig: { responseMimeType: 'application/json' }
      });

      const contentParts: any[] = [{ text: systemPrompt }, { text: inputData }];

      if (images && images.length > 0) {
        for (const img of images.slice(0, 4)) {
          const base64Data = typeof img === 'string' ? img : img.base64;
          const mimeType = typeof img === 'string' ? 'image/jpeg' : (img.mimeType || 'image/jpeg');
          const cleanBase64 = base64Data.replace(/^data:image\/\w+;base64,/, "");

          contentParts.push({
            inlineData: {
              mimeType,
              data: cleanBase64,
            }
          });
        }
      }

      // Gemini execution with 4-second timeout limit and Zod validation
      const resultText = await runWithTimeout((async () => {
        const res = await model.generateContent(contentParts);
        return res.response.text();
      })(), 4000, "Gemini");

      const clean = resultText.replace(/```json|```/g, '').trim();
      const parsed = JSON.parse(clean);
      diagnosis = diagnosisSchema.parse(parsed);
      modelUsed = 'gemini-1.5-flash';
    } catch (geminiErr: any) {
        console.error("[route] Error:", geminiErr);
      console.error("[Diagnose API] Gemini failed or timed out, transitioning to Tier 2 (Anthropic Claude)...", geminiErr);

      // ─── TIER 2: ANTHROPIC CLAUDE (Fallback 1 — US provider, DPDP-whitelisted) ───
      try {
        console.warn("[Diagnose API] Attempting Tier 2: Anthropic Claude");
        const resultText = await runWithTimeout(
          directAnthropicFetch(
            systemPrompt,
            inputData,
            'claude-3-5-sonnet-20241022',
            0.3,
            2048
          ),
          4000,
          "Claude"
        );
        const clean = resultText.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(clean);
        diagnosis = diagnosisSchema.parse(parsed);
        modelUsed = 'claude-3-5-sonnet';
      } catch (claudeErr: any) {
          console.error("[route] Error:", claudeErr);
        console.error("[Diagnose API] Claude failed or timed out, deploying Tier 3 local wisdom fallback...", claudeErr);

        // ─── TIER 3: LOCAL OFFLINE WISDOM (Ultimate Catch-All) ───
        const localAdvice = getLocalHealingAdvice(cropName ? cropName.toLowerCase() : "unknown");
        diagnosis = {
          disease: localAdvice.signal || "General Crop Impairment",
          disease_te: "సాధారణ పంట సమస్య",
          confidence: 60,
          severity: "medium",
          cause: "Farming stress or local environmental imbalance.",
          cause_te: "వాతావరణం లేదా నేల మార్పుల వల్ల కలిగిన ఒత్తిడి.",
          remedy: {
            immediate: localAdvice.advice,
            immediate_te: "వెంటనే జీవామృతం లేదా పశువుల మూత్రం స్ప్రే చేయండి.",
            preparation: "Jeevamrit: Mix 10kg cow dung, 10L urine, 2kg jaggery, 2kg pulse flour, and a handful of farm soil in 200L water. Ferment for 7 days.",
            preparation_te: "జీవామృతం: 10 కిలోల ఆవు పేడ, 10 లీటర్ల మూత్రం, 2 కిలోల బెల్లం, 2 కిలోల శనగపిండి, గుప్పెడు మట్టిని 200 లీటర్ల నీటిలో కలిపి 7 రోజులు ఉంచాలి.",
            application: "Apply to root zone or spray on leaves during cool hours.",
            application_te: "చల్లని వేళల్లో ఆకులపై స్ప్రే చేయాలి లేదా వేరు భాగంలో పోయాలి.",
            followup_days: 7,
            do_not: "Avoid any synthetic/chemical fertilizer application.",
            do_not_te: "రసాయన ఎరువులు లేదా పురుగుమందులు వాడకండి."
          },
          soil_connection: "Soil microbiome requires organic inputs to build defense pathways.",
          prevention: "Implement diverse crop rotations and maintain continuous mulching cover.",
          prevention_te: "పంట మార్పిడి పద్ధతులను పాటించండి మరియు నేలపై ఆచ్ఛాదన ఉంచండి.",
          escalate: true,
          escalate_reason: "All cloud AI providers unreachable. Deployed offline local wisdom."
        };
        modelUsed = 'local-wisdom';
      }
    }

    // Flag for escalation if confidence is too low
    if (diagnosis && diagnosis.confidence < 75) {
      diagnosis.escalate = true;
      if (!diagnosis.escalate_reason) {
        diagnosis.escalate_reason = `Confidence ${diagnosis.confidence}% — below threshold. Recommend expert review.`;
      }
    }

    // Save to Supabase disease_detections table for tracking
    try {
      const supabase = getSupabaseServerAdmin();
      await supabase.from('disease_detections').insert({
        crop_name: cropName || 'Unknown',
        disease_name: diagnosis.disease,
        confidence: diagnosis.confidence,
        severity: diagnosis.severity,
        model_used: modelUsed,
        gps_lat: roundGPSCoordinate(gpsLocation?.lat ?? 0) ?? 0,
        gps_lng: roundGPSCoordinate(gpsLocation?.lng ?? 0) ?? 0,
        created_at: new Date().toISOString()
      });
    } catch (dbErr) {
      console.warn("[Diagnose API] Failed to log detection to Supabase:", dbErr);
    }

    return NextResponse.json({
      success: true,
      diagnosis,
      model_used: modelUsed,
    });

  } catch (error: any) {
    console.error('[Diagnose API] CRITICAL ERROR:', error);
    return NextResponse.json({
      success: false,
      error: 'An error occurred during diagnosis. Please try again.',
      fallback: true,
    }, { status: 500 });
  }
}
