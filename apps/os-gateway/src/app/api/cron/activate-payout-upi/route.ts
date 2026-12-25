import { requireCronSecret } from "@/lib/security/route-guards";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { NextResponse, NextRequest } from "next/server";
import { withCronLock } from "@/lib/cron/with-cron-lock";

// =====================================================================
// WO-IC-001 FINAL (T4) — W5 activate-payout-upi containment.
// Authority: #145/7196510756 (W5: "check update error and affected row
// before counting, held refusal"), #145/7198295045.
//
//   - HELD farmers (provenance NULL/synthetic/unknown) are REFUSED —
//     their staged UPI change is never activated (no held exceptions).
//   - Every update is checked: the update error AND the affected row
//     are verified before counting; failures are named per-farmer in
//     the response, never a silent 200.
// =====================================================================

function isHeld(provenance: string | null | undefined): boolean {
    return provenance !== 'verified_real' && provenance !== 'post_containment_auth';
}

export async function GET(req: NextRequest) {
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const result = await withCronLock('activate-payout-upi', 300, async () => {
        const supabase = getSupabaseServerAdmin();
        // 1. Find all farmers where payout_upi_change_requested_at < NOW() - 24 HOURS
        const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

        // 🔐 WO-IC-001 (W5): read provenance too — held rows are refused.
        const { data: readyUpdates, error: readError } = await supabase
            .from('farmers')
            .select('id, payout_upi_pending, provenance_class')
            .not('payout_upi_pending', 'is', null)
            .lt('payout_upi_change_requested_at', twentyFourHoursAgo);

        if (readError) {
            // Checked read — a read failure is a named failure, not "no work".
            return NextResponse.json(
                { message: 'Failed to read pending UPI updates.', error: readError.message },
                { status: 500 }
            );
        }

        if (!readyUpdates || readyUpdates.length === 0) {
            return NextResponse.json({ message: "No pending UPI updates ready." });
        }

        // 2. Apply updates with per-row verification
        let updated = 0;
        const heldRefusals: string[] = [];
        const failures: Array<{ id: string; reason: string }> = [];

        for (const farmer of readyUpdates) {
            // 🔐 WO-IC-001 (W5): held refusal — no exceptions via HTTP/cron.
            if (isHeld(farmer.provenance_class)) {
                heldRefusals.push(farmer.id);
                continue;
            }

            // 🔐 WO-IC-001 (W5/T-C5): checked update — verify error AND
            // affected row before counting.
            const { data: applied, error: updateError } = await supabase
                .from('farmers')
                .update({
                    payout_upi_id: farmer.payout_upi_pending,
                    payout_upi_pending: null,
                    payout_upi_change_requested_at: null
                })
                .eq('id', farmer.id)
                .select('id')
                .single();

            if (updateError) {
                failures.push({ id: farmer.id, reason: updateError.message });
                continue;
            }
            if (!applied || !applied.id) {
                failures.push({ id: farmer.id, reason: 'zero rows affected' });
                continue;
            }
            updated++;
        }

        return NextResponse.json({
            message: `Activated ${updated} UPI IDs.`,
            activated: updated,
            held_refusals: heldRefusals,
            held_refusal_count: heldRefusals.length,
            failures,
            failure_count: failures.length,
        });
    });
    return result || NextResponse.json({ skipped: true, reason: 'locked_or_failed' }, { status: 200 });
}
