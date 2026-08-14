import { NextRequest } from "next/server";
import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';

const SESSION_COOKIE = "jayeone_admin_session";

export const GET = withErrorMonitoring(async (req: NextRequest) => {
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;

    if (!await verifyAdminSession(sessionCookie)) {
        return apiError("Unauthorized", 401);
    }

    const supabase = getSupabaseServerAdmin();

    // Fetch collusion signals (buyers buying exclusively from one farmer)
    const { data: collusionData, error: collusionError } = await supabase
        .rpc('get_collusion_signals', { min_order_count: 5, max_days: 30 });

    if (collusionError) {
        return apiError("Failed to fetch collusion signals", 500);
    }

    // Fetch review velocity (customers reviewing too fast)
    const { data: reviewData, error: reviewError } = await supabase
        .rpc('get_review_velocity', { hours_window: 24, min_reviews: 5 });

    if (reviewError) {
        return apiError("Failed to fetch review velocity", 500);
    }

    return apiSuccess({
        collusion: collusionData || [],
        reviewVelocity: reviewData || [],
        analyzed_at: new Date().toISOString()
    });
}, {
    route: '/api/admin/trust-signals',
    method: 'GET'
});
