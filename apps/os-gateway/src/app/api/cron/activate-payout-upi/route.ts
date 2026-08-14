import { requireCronSecret } from "@/lib/security/route-guards";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { NextResponse, NextRequest } from "next/server";
import { withCronLock } from "@/lib/cron/with-cron-lock";

export async function GET(req: NextRequest) {
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const result = await withCronLock('activate-payout-upi', 300, async () => {
        const supabase = getSupabaseServerAdmin();
        // 1. Find all farmers where payout_upi_change_requested_at < NOW() - 24 HOURS
        const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        
        const { data: readyUpdates } = await supabase
            .from('farmers')
            .select('id, payout_upi_pending')
            .not('payout_upi_pending', 'is', null)
            .lt('payout_upi_change_requested_at', twentyFourHoursAgo);

        if (!readyUpdates || readyUpdates.length === 0) {
            return NextResponse.json({ message: "No pending UPI updates ready." });
        }

        // 2. Apply updates
        let updated = 0;
        for (const farmer of readyUpdates) {
            await supabase
                .from('farmers')
                .update({
                    payout_upi_id: farmer.payout_upi_pending,
                    payout_upi_pending: null,
                    payout_upi_change_requested_at: null
                })
                .eq('id', farmer.id);
            updated++;
        }

        return NextResponse.json({ message: `Activated ${updated} UPI IDs.` });
    });
    return result || NextResponse.json({ skipped: true, reason: 'locked_or_failed' }, { status: 200 });
}
