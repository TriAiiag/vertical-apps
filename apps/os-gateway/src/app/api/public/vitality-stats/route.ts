import { NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';

/**
 * /api/public/vitality-stats — Truth Pass rewrite (issue #103 unified P0).
 *
 * What this route said before, and why it was wrong:
 *  - pesticideFreePct: rounded the AVERAGE MODEL CONFIDENCE of arbiter
 *    decisions and presented it as a "% pesticide-free" figure — a
 *    confidence number is not a lab result, and 30%-confidence rows made
 *    the banner an anti-trust signal.
 *  - totalScans/scansPassed: real counts + fabricated +1240/+1238
 *    "historical baseline" inflation (94% pass rate with zero real
 *    passed scans).
 *  - freshnessScore: clamped 7–10 with a 9.4 default — theater.
 *  - On DB error: returned a fully fabricated "all good" payload
 *    (100% pesticide-free) — the worst failure mode possible.
 *
 * What it returns now: real counts, real average confidence labeled as
 * exactly that, and honest nulls when there is no data. Consumers render
 * what exists and hide what doesn't.
 */
export async function GET() {
    const supabase = getSupabaseServerAdmin();

    try {
        const [{ count: totalScans }, { count: scansPassed }, { data: purityData }] = await Promise.all([
            supabase.from('arbiter_decisions').select('*', { count: 'exact', head: true }),
            supabase.from('arbiter_decisions').select('*', { count: 'exact', head: true })
                // r133 (#103, panel-E correction): 'scansPassed' means
                // "cleared for listing" — mirror the activation semantics
                // (products/create + activate accept SAFE and MONITOR), not
                // SAFE alone: Trust Court is the only SAFE writer and its
                // queue filter can't see fresh escalations yet (review_status
                // casing). The old lowercase 'safe' read 0 forever.
                .in('final_status', ['SAFE', 'MONITOR']),
            supabase.from('arbiter_decisions').select('confidence'),
        ]);

        const avgModelConfidence = purityData && purityData.length > 0
            ? Number((purityData.reduce((acc: number, curr: { confidence: number | null }) => acc + (curr.confidence || 0), 0) / purityData.length).toFixed(2))
            : null;

        return NextResponse.json({
            totalScans: totalScans ?? 0,
            scansPassed: scansPassed ?? 0,
            avgModelConfidence,
            lastUpdated: new Date().toISOString(),
        });

    } catch (error) {
        console.error('[VitalityStats] Error:', error);
        // Honest failure: no fabricated numbers on the error path.
        return NextResponse.json({
            totalScans: 0,
            scansPassed: 0,
            avgModelConfidence: null,
            lastUpdated: new Date().toISOString(),
            error: 'stats unavailable',
        });
    }
}
