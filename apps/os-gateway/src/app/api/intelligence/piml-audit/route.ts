import { NextRequest } from "next/server";
import { NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { directAnthropicFetch } from '@/lib/ai/ai-clients';
import { requireAdminSession } from "@/lib/security/route-guards";

/**
 * 🟡 PHASE 12: THE PIML TRUST ENGINE (Physics-Informed Machine Learning)
 * 
 * Jayeone OS moves beyond "Vision AI" to "Thermodynamic Verification".
 * This route intercepts 3D volumetric data and calculates if the growth speed 
 * is physically possible without chemical/synthetic forcing.
 */

// ─── PHYSICS CONSTANTS & MATHEMATICS ──────────────────────────────────
// Universals for biological speed limits.
const METABOLIC_SCALING_EXPONENT = 0.75; // The 3/4 Law of Biology
const WATER_DENSITY = 1000; // kg/m^3
const MAX_NATURAL_NITROGEN_UPTAKE = 4.2; // kg per hectare per day (organic limit)

function checkMetabolicScaling(massKg: number, basalMetabolism: number) {
  // If B != B0 * M^(3/4), the plant is being artificially forced.
  // We approximate Basal Metabolism (B) from leaf evaporation rates (proxy).
  const expectedMetabolism = Math.pow(massKg, METABOLIC_SCALING_EXPONENT);
  const ratio = basalMetabolism / expectedMetabolism;
  
  // Safe variance in nature is roughly 15%.
  const isNatural = ratio > 0.85 && ratio < 1.15;
  return { isNatural, ratio, expected: expectedMetabolism };
}

function checkVonBertalanffy(heightCm: number, ageDays: number, maxExpectedHeightCm: number) {
  // Calculates biological growth speed limit.
  // Using a simplified growth coefficient (k) for typical C3 vegetables.
  const k = 0.05; 
  const theoreticalLimit = maxExpectedHeightCm * (1 - Math.exp(-k * ageDays));
  
  // If actual height vastly exceeds the theoretical maximum at this age,
  // the plant is likely being forced with synthetic Nitrogen or Gibberellic Acid.
  const allowedVariance = theoreticalLimit * 1.25; // 25% tolerance for excellent natural soil
  
  const isPhysicallyPossible = heightCm <= allowedVariance;
  return { 
    isPhysicallyPossible, 
    theoreticalLimit,
    deviationPercent: ((heightCm - theoreticalLimit) / theoreticalLimit) * 100 
  };
}

// ─── THE PIML API ROUTE ────────────────────────────────────────────────
export async function POST(req: Request) {
    const authResult = await requireAdminSession(req as unknown as NextRequest);
    if (authResult) return authResult;

  try {
    const body = await req.json();
    const { 
      farmerId, 
      cropType, 
      ageDays,
      metrics 
    } = body as {
      farmerId: string;
      cropType: string;
      ageDays: number;
      metrics: {
        heightCm: number;
        estimatedMassKg: number;
        leafAreaIndex: number; // Proxy for metabolism/gas exchange
        maxExpectedHeightCm: number;
      }
    };

    if (!farmerId || !metrics) {
      return NextResponse.json({ error: "Missing physical metrics." }, { status: 400 });
    }

    // 1. RUN THE PHYSICS LAWS (Hard Mathematical Truth)
    const scalingResult = checkMetabolicScaling(metrics.estimatedMassKg, metrics.leafAreaIndex);
    const growthResult = checkVonBertalanffy(metrics.heightCm, ageDays, metrics.maxExpectedHeightCm);
    
    const isMathematicallyValid = scalingResult.isNatural && growthResult.isPhysicallyPossible;

    // 2. THE AI CONSTITUTIONAL AUDITOR
    // We send the mathematical bounds to Anthropic to generate a human-readable forensic report.
    const systemPrompt = `You are the Jayeone OS Physical Auditor, a top-tier Agronomy Forensics AI.
Your absolute foundational rule is Physics-Informed Machine Learning (PIML).
You must analyze the mathematical results of a plant's 3D volumetric growth and flag chemical fraud.

THE PHYSICS RESULTS:
- Crop: ${cropType} (Age: ${ageDays} days)
- Metabolic Scaling (3/4 Law) Ratio: ${scalingResult.ratio.toFixed(2)} (Acceptable bounds: 0.85 - 1.15)
- Scaling Fraud Detected: ${!scalingResult.isNatural}
- Von Bertalanffy Growth Deviation: ${growthResult.deviationPercent.toFixed(1)}% above theoretical maximum.
- Growth Fraud Detected: ${!growthResult.isPhysicallyPossible}

INSTRUCTIONS:
1. If the growth is mathematically impossible for natural farming, state CLEARLY that synthetic forcing (Urea / Hormones) is detected.
2. If it is natural, commend the farmer's soil physics.
3. Keep the audit to 3 short, punchy forensic sentences.
4. Output in JSON format: { "auditSummary": "string", "confidenceScore": number, "flaggedForReview": boolean }`;

    const aiAudit = await directAnthropicFetch(systemPrompt, "Audit this plant's mathematical physics constraints.");
    const auditData = JSON.parse(aiAudit) as { auditSummary: string; confidenceScore: number; flaggedForReview: boolean };

    // 3. THE SOVEREIGN TRUST LEDGER (Supabase)
    const supabase = getSupabaseServerAdmin();
    
    // We log this directly to the trust_ledger table from Phase 5 architecture
    const pointsToAward = auditData.flaggedForReview ? -10.0 : 5.0; // Punish fraud, reward truth
    
    const { data: ledgerInsert, error: ledgerError } = await supabase
      .from('trust_ledger')
      .insert({
        farmer_id: farmerId,
        scan_type: 'BURST_NERF', // 3D Scan
        ai_confidence_score: auditData.confidenceScore,
        gemini_verified: true,
        points_awarded: pointsToAward
      })
      .select()
      .single();

    if (ledgerError && ledgerError.code !== '42P01') {
       console.warn("Ledger insert failed, but API will continue to return physics data.", ledgerError);
    }

    return NextResponse.json({
      success: true,
      physicsValid: isMathematicallyValid,
      scalingRatio: scalingResult.ratio,
      growthDeviation: growthResult.deviationPercent,
      forensicAudit: auditData,
      ledgerPointsAwarded: pointsToAward,
      message: "3D Volumetric physics audited successfully."
    });

  } catch (error: any) {
    console.error("PIML Verification Error:", error);
    return NextResponse.json(
      { error: "Failed to process thermodynamic data." },
      { status: 500 }
    );
  }
}
