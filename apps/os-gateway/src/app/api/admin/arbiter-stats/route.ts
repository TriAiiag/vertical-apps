import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';

/**
 * 🔐 SECURITY FIX (P-4, AUDIT-CORRECTED 2026-09-03): arbiter-stats
 *
 * The Phase-7 zip's version of this file DID NOT COMPILE — it pasted the SQL
 * migration for the aggregate RPCs into the .ts file using SQL comment
 * syntax (`--`), producing 25+ parse errors (TS1005/TS1434) from line 85.
 * Empirically verified: `tsc --noEmit` fails on their file, passes on this
 * one. The RPC DDL now lives where it belongs — in migration
 * 20260825000011_arbiter_aggregate_rpcs.sql (both migration trees).
 *
 * Diagnosis (VERIFIED REAL): the original route ran 3 unbounded scans —
 *   :16 `.select('created_at, confidence')`            (every decision row)
 *   :24 `.select('crop_name')`                          (every decision row)
 *   :31 `.select('safety_override_fired').eq(...)`      (every override row)
 * and only query 4 was bounded (.limit(10)).
 *
 * CONSUMER-CONTRACT NOTE (also missed by the Phase-7 zip): the admin
 * arbiter-dashboard page consumes the RAW shapes —
 *   stats.trend[].{created_at, confidence}  (groups + averages client-side)
 *   stats.crops[].{crop_name}               (counts client-side)
 * Feeding the RPC's pre-aggregated rows straight into the old page would
 * have zeroed the trend chart (item.confidence undefined) and flattened the
 * crop distribution (1 row per crop → every bar = 1). This route therefore
 * returns the AGGREGATED shapes, and the corrected dashboard page (shipped
 * alongside) consumes them; the page keeps a legacy-shape fallback for the
 * window before the RPC migration is applied, so both halves can deploy in
 * any order.
 */

export async function GET(req: NextRequest) {
    try {
        const unauthorized = await requireAdminSession(req);
        if (unauthorized) return unauthorized;

        const supabase = getSupabaseServerAdmin();

        // Query 1 (aggregated): confidence trend by day, last 30 days.
        // RPC created by 20260825000011_arbiter_aggregate_rpcs.sql.
        // Returns: { day: DATE, avg_confidence: NUMERIC, count: BIGINT }[]
        const { data: trendAgg, error: trendError } = await supabase
            .rpc('get_arbiter_confidence_trend', { days_back: 30 });

        // Query 2 (aggregated): crop distribution.
        // Returns: { crop_name: TEXT, count: BIGINT }[]
        const { data: cropAgg, error: cropError } = await supabase
            .rpc('get_arbiter_crop_distribution');

        const rpcAvailable = !trendError && !cropError;

        if (!rpcAvailable) {
            // Fallback window: RPC migration not yet applied. Use BOUNDED
            // raw queries (never the original unbounded scans) and the
            // legacy row shapes, which the corrected dashboard page still
            // understands. Log loudly so ops applies migration …11.
            console.warn(
                '[Arbiter-Stats] Aggregate RPCs unavailable (apply migration 20260825000011):',
                trendError?.message || cropError?.message
            );

            const [{ data: trendRows, error: trendRowErr },
                   { data: cropRows, error: cropRowErr }] = await Promise.all([
                supabase
                    .from('arbiter_decisions')
                    .select('created_at, confidence')
                    .order('created_at', { ascending: true })
                    .limit(2000),
                supabase
                    .from('arbiter_decisions')
                    .select('crop_name')
                    .limit(5000),
            ]);

            if (trendRowErr) throw trendRowErr;
            if (cropRowErr) throw cropRowErr;

            // count + head:true → server-side count, ZERO rows transferred
            // (the old code transferred every matching row just to .length).
            const { count: safetyCount, error: safetyError } = await supabase
                .from('arbiter_decisions')
                .select('*', { count: 'exact', head: true })
                .eq('safety_override_fired', true);
            if (safetyError) throw safetyError;

            const { data: recentDetections, error: recentError } = await supabase
                .from('disease_detections')
                .select('id, crop_name, disease_name, confidence, created_at')
                .order('created_at', { ascending: false })
                .limit(10);
            if (recentError) throw recentError;

            return apiSuccess({
                trend: trendRows || [],
                crops: cropRows || [],
                safetyCount: safetyCount || 0,
                recent: recentDetections || [],
                aggregated: false,
            });
        }

        // RPC path — safety count the cheap way (head:true, no rows).
        const { count: safetyCount, error: safetyError } = await supabase
            .from('arbiter_decisions')
            .select('*', { count: 'exact', head: true })
            .eq('safety_override_fired', true);
        if (safetyError) throw safetyError;

        // Query 4 (already bounded — unchanged from the original).
        const { data: recentDetections, error: recentError } = await supabase
            .from('disease_detections')
            .select('id, crop_name, disease_name, confidence, created_at')
            .order('created_at', { ascending: false })
            .limit(10);
        if (recentError) throw recentError;

        return apiSuccess({
            trend: trendAgg || [],
            crops: cropAgg || [],
            safetyCount: safetyCount || 0,
            recent: recentDetections || [],
            aggregated: true,
        });

    } catch (error: any) {
        console.error('[Arbiter Stats] Error:', error);
        return apiError(`Internal error: ${error.message}`, 500);
    }
}
