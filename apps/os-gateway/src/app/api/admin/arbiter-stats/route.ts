import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";

import { requireAdminSession } from "@/lib/security/route-guards";

export async function GET(req: NextRequest) {
    try {
        const unauthorized = await requireAdminSession(req);
        if (unauthorized) return unauthorized;

        const supabase = getSupabaseServerAdmin();

        // 1. Fetch Confidence Trend (Aggregated by Day)
        const { data: trendData, error: trendError } = await supabase
            .from('arbiter_decisions')
            .select('created_at, confidence')
            .order('created_at', { ascending: true });

        if (trendError) throw trendError;

        // 2. Fetch Crop Distribution
        const { data: cropData, error: cropError } = await supabase
            .from('arbiter_decisions')
            .select('crop_name');

        if (cropError) throw cropError;

        // 3. Fetch Safety Overrides
        const { data: safetyData, error: safetyError } = await supabase
            .from('arbiter_decisions')
            .select('safety_override_fired')
            .eq('safety_override_fired', true);

        if (safetyError) throw safetyError;

        // 4. Fetch Recent Detections
        const { data: recentDetections, error: recentError } = await supabase
            .from('disease_detections')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(10);

        if (recentError) throw recentError;

        return NextResponse.json({
            trend: trendData,
            crops: cropData,
            safetyCount: safetyData?.length || 0,
            recent: recentDetections
        });

    } catch (err: any) {
        console.error("[Arbiter-Stats] API Error:", err);
        return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
    }
}
