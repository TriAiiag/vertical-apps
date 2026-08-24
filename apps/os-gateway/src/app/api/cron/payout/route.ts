import { NextRequest } from "next/server";
import { requireCronSecret } from "@/lib/security/route-guards";
import { withCronLock } from "@/lib/cron/with-cron-lock";
import { apiSuccess } from "@/lib/api-utils";
import { FEATURE_FLAGS } from "@/lib/feature-flags";
import { calculateTCS } from "@/lib/compliance/tcs-service";
import { getSupabaseServerAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

async function handlePayout(req: NextRequest): Promise<Response> {
  const unauthorized = await requireCronSecret(req);
  if (unauthorized) return unauthorized;

  const result = await withCronLock("cron:payout", 300, async () => {
    if (!FEATURE_FLAGS.TCS_REMITTANCE_ENABLED) {
      console.warn("TCS feature flag disabled – awaiting legal approval. Holding payouts.");
      return apiSuccess({ status: "HELD_FOR_COMPLIANCE", reason: "TCS feature flag disabled" });
    }

    const supabase = getSupabaseServerAdmin();
    
    // Statutory Indian Financial Year Calculation (April 1 to March 31)
    const now = new Date();
    const currentYear = now.getFullYear();
    const startYear = now.getMonth() < 3 ? currentYear - 1 : currentYear;
    const endYearShort = (startYear + 1) % 100;
    const currentFY = `FY${startYear}-${endYearShort < 10 ? '0' + endYearShort : endYearShort}`;

    // Query pending payouts
    const { data: pendingPayouts, error: fetchErr } = await supabase
      .from("payouts")
      .select("id, farmer_id, amount, status")
      .eq("status", "PENDING")
      .limit(50);

    if (fetchErr) {
      console.error("[Payout Cron] Failed to fetch pending payouts:", fetchErr);
      return apiSuccess({ status: "ERROR", error: fetchErr.message });
    }

    const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
    const processed = [];

    for (const payout of pendingPayouts || []) {
      // Query farmer's cumulative turnover for the financial year
      const { data: farmerData } = await supabase
        .from("farmers")
        .select("pan_number, cumulative_turnover")
        .eq("id", payout.farmer_id)
        .single();

      const cumulativeTurnover = Number(farmerData?.cumulative_turnover || 0);
      const rawPan = (farmerData?.pan_number || '').trim().toUpperCase();
      const hasPAN = Boolean(rawPan && PAN_REGEX.test(rawPan));

      // Statutory Income Tax Act Section 206C(1H) calculation
      const tcsResult = calculateTCS(
        Number(payout.amount),
        cumulativeTurnover,
        hasPAN,
        currentFY
      );

      // Record TCS deduction
      if (tcsResult.tcs_amount > 0) {
        await supabase.from("tcs_remittance_log").insert({
          farmer_id: payout.farmer_id,
          payout_id: payout.id,
          tcs_amount: tcsResult.tcs_amount,
          gross_amount: tcsResult.gross_turnover,
          cumulative_turnover: tcsResult.cumulative_turnover,
          financial_year: currentFY,
          rate_applied: tcsResult.tcs_rate,
          pan_provided: hasPAN
        });
      }

      // Update farmer's cumulative turnover
      await supabase
        .from("farmers")
        .update({ cumulative_turnover: tcsResult.cumulative_turnover })
        .eq("id", payout.farmer_id);

      // Update payout status
      await supabase
        .from("payouts")
        .update({
          status: "PROCESSED",
          tcs_amount: tcsResult.tcs_amount,
          net_amount: tcsResult.net_payout,
          processed_at: new Date().toISOString()
        })
        .eq("id", payout.id);

      processed.push({
        payout_id: payout.id,
        tcs_deducted: tcsResult.tcs_amount,
        net_amount: tcsResult.net_payout
      });
    }

    return apiSuccess({
      status: "success",
      processed_count: processed.length,
      payouts: processed
    });
  });

  if (!result) {
    return apiSuccess({ status: "LOCKED", message: "Concurrent payout job is active" });
  }

  return result;
}

export async function GET(req: NextRequest) {
  return handlePayout(req);
}

export async function POST(req: NextRequest) {
  return handlePayout(req);
}
