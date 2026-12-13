import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";

export const revalidate = 300; // Cache for 5 minutes

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ decisionId: string }> }
) {
    try {
        const { decisionId } = await params;
        if (!decisionId) {
            return NextResponse.json({ error: "Decision ID required" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();

        // Fetch the decision with farmer name
        const { data: decision, error } = await supabase
            .from('arbiter_decisions')
            .select(`
                id,
                crop_name,
                disease,
                confidence,
                affected_area_pct,
                final_status,
                scouting_images,
                created_at,
                quality_flag,
                whisper_note,
                full_response,
                lat,
                lng,
                farmers (
                    name,
                    area
                )
            `)
            .eq('id', decisionId)
            .single();

        if (error || !decision) {
            console.error("[Trace API] Error:", error);
            return NextResponse.json({ error: "Trace not found" }, { status: 404 });
        }

        // Return only safe fields for public viewing.
        // R346 Batch A (T4 trust pass, R345 C5/A3): accurate field names and
        // honest nulls — classifier confidence is exposed as `aiConfidence`
        // (never a purity name), absent farmer/area stay null (no invented
        // identity fallbacks), grade comes ONLY from the decision's own
        // trust envelope (no confidence-threshold synthesis), and coordinate
        // PRESENCE is described as `hasCoordinates` — it is not GPS
        // verification.
        return NextResponse.json({
            success: true,
            trace: {
                id: decision.id,
                crop: decision.crop_name,
                diagnosis: decision.disease,
                aiConfidence: decision.confidence,
                status: decision.final_status,
                images: decision.scouting_images,
                timestamp: decision.created_at,
                grade: decision.full_response?.trust_envelope?.market_grade ?? null,
                farmer: (decision.farmers as any)?.name ?? null,
                location: (decision.farmers as any)?.area ?? null,
                acousticNote: decision.full_response?.acoustic_note || decision.whisper_note || null,
                hasCoordinates: !!(decision.lat && decision.lng)
            }
        });

    } catch (err) {
        console.error("[Trace API] Unexpected Error:", err);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
