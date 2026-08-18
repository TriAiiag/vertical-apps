import { NextRequest } from "next/server";
import { requireCronSecret } from "@/lib/security/route-guards";
import { withCronLock } from "@/lib/cron/with-cron-lock";
import { apiSuccess } from "@/lib/api-utils";
import { FEATURE_FLAGS } from "@/lib/feature-flags";

export const dynamic = "force-dynamic";

async function handlePayout(req: NextRequest) {
  const unauthorized = await requireCronSecret(req);
  if (unauthorized) return unauthorized;

  return withCronLock("cron:payout", 300, async () => {
    if (!FEATURE_FLAGS.TCS_REMITTANCE_ENABLED) {
      console.warn("TCS feature flag disabled – awaiting legal approval. Holding payouts.");
      return apiSuccess({ status: "HELD_FOR_COMPLIANCE", reason: "TCS feature flag disabled" });
    }

    // Proceed with actual transfer (RazorpayX API call)
    return apiSuccess({ status: "success" });
  });
}

export async function GET(req: NextRequest) {
  return handlePayout(req);
}

export async function POST(req: NextRequest) {
  return handlePayout(req);
}
