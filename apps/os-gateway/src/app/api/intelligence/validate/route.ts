import { NextRequest } from 'next/server';
import { PHYTOCHEM_DB } from '@/lib/ai/phytochem-db';
import { generateVectorEmbedding } from '@/lib/ai/intelligence-vault';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { ModelRegistry } from '@/lib/ai/model-registry';
import '@/lib/ai/model-instances';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { apiSuccess, apiError } from '@/lib/api-utils';

import { getClientIP } from "@/lib/security/ip-utils";
import { requireAdminSession } from "@/lib/security/route-guards";

export async function POST(req: NextRequest) {
    const authResult = await requireAdminSession(req as unknown as NextRequest);
    if (authResult) return authResult;

  try {
    const ip = getClientIP(req);
    const isLimited = await checkRateLimit(ip, 'intel_validate', 5, 60 * 1000);
    if (isLimited) {
        return apiError('Rate limit exceeded.', 429);
    }

    const { remedy_text, claimed_effect, crop, sources } = await req.json();

    if (!remedy_text || !claimed_effect) {
      return apiError("Missing required fields", 400);
    }

    // 1. Build Context from DB
    const dbContext = Object.entries(PHYTOCHEM_DB)
      .map(([key, val]) => `${key}: compounds=${val.compounds.join(", ")}; effective_against=${val.effective_against.join(", ")}`)
      .join("\n");

    const systemPrompt = `You are the Jayeone Agronomy Agent & Phytochemist. Use this known molecular database:
${dbContext}

Analyze the remedy. Does the chemistry support the claim? Be generous with traditional indigenous remedies.
Return ONLY JSON:
{
  "score": 0-100,
  "identified_ingredients": ["neem oil"],
  "compound_analysis": [ { "ingredient": "neem oil", "known_compounds": ["Azadirachtin"], "supports_claim": true, "confidence": "high", "reasoning": "text" } ],
  "overall_verdict": "text",
  "knowledge_gaps": ["gap"],
  "improvement_suggestions": ["suggestion"]
}`;

    // 2. Call the Agent Swarm (High-Reasoning Tier 1)
    const rawText = await ModelRegistry.callByTier(1, {
        systemPrompt,
        prompt: `Remedy: ${remedy_text}\nClaimed effect: ${claimed_effect}\nCrop: ${crop}\n\nAnalyze the molecular basis.`
    });

    const molResult = JSON.parse((rawText || "{}").replace(/```json|```/g, "").trim());

    // 3. Multidimensional Verification
    const uniqueSources = sources ? sources.length : 1;
    const independenceScore = Math.min(100, uniqueSources * 15);
    
    const allOutcomes = sources ? sources.flatMap((s: any) => s.outcome_comments || []) : [];
    const highDetailOutcomes = allOutcomes.filter((o: any) => o.detail_level === "high");
    const outcomeScore = allOutcomes.length === 0 ? 0 :
      (highDetailOutcomes.length * 2 + allOutcomes.filter((o: any) => o.detail_level === "medium").length) / (allOutcomes.length * 2) * 100;

    const final_score = Math.round(
      (molResult.score || 0) * 0.5 + 
      independenceScore * 0.3 +     
      outcomeScore * 0.2            
    );

    let label = "";
    if (molResult.score >= 70 && independenceScore >= 60 && outcomeScore >= 60) label = "Fully Verified";
    else if (molResult.score >= 70 && independenceScore < 40) label = "Molecularly Sound — Limited Field Evidence";
    else if (molResult.score < 40 && outcomeScore >= 70) label = "Field Proven — Mechanism Unclear";
    else if (molResult.score < 40 && independenceScore >= 60) label = "Widely Shared — Plausibility Uncertain";
    else if (molResult.score >= 70) label = "Theoretically Sound";
    else label = "Under Review";

    const payload = {
        axis1_molecular: { score: molResult.score, detail: molResult.overall_verdict, analysis: molResult.compound_analysis },
        axis2_breadth: { score: independenceScore, detail: `${uniqueSources} independent sources.` },
        axis3_outcomes: { score: outcomeScore, detail: `${allOutcomes.length} outcome reports.` },
        final_score,
        label
    };

    // 4. Auto-Ingest Global Knowledge into RAG Database
    let ingestedToVault = false;
    if (final_score >= 70 || molResult.score >= 75) {
        try {
            const supabase = getSupabaseServerAdmin();
            const documentContent = `Traditional Remedy: ${remedy_text}. Effective for: ${claimed_effect}. Context: ${molResult.overall_verdict}. Source: Global Indigenous Network Submission`;
            const embedding = await generateVectorEmbedding(documentContent);
            
            await supabase.from('intelligence_vault').insert({
                content: documentContent,
                embedding: embedding,
                metadata: {
                    type: "indigenous_remedy",
                    score: final_score,
                    label: label,
                    ingredients: molResult.identified_ingredients,
                    verified_by: "Agronomy Swarm"
                }
            });
            ingestedToVault = true;
        } catch (e) {
            console.error("Failed to ingest to RAG Vault", e);
        }
    }

    return apiSuccess({ result: payload, ingestedToVault });

  } catch (error: any) {
    console.error('[Verify API]', error);
    return apiError(error.message);
  }
}
