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

        // Return only safe fields for public viewing
        return NextResponse.json({
            success: true,
            trace: {
                id: decision.id,
                crop: decision.crop_name,
                diagnosis: decision.disease,
                purityScore: decision.confidence,
                status: decision.final_status,
                images: decision.scouting_images,
                timestamp: decision.created_at,
                grade: decision.full_response?.trust_envelope?.market_grade || (decision.confidence > 90 ? 'A' : 'B'),
                farmer: (decision.farmers as any)?.name || "Sovereign Farmer",
                location: (decision.farmers as any)?.area || "Narpala Cluster",
                acousticNote: decision.full_response?.acoustic_note || decision.whisper_note,
                isGpsVerified: !!(decision.lat && decision.lng)
            }
        });

    } catch (err) {
        console.error("[Trace API] Unexpected Error:", err);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
