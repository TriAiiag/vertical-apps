import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { cookies } from "next/headers";
import { apiSuccess, apiError } from '@/lib/api-utils';

const SESSION_COOKIE = "jayeone_admin_session";

export async function GET(req: Request) {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE)?.value;

    if (!await verifyAdminSession(sessionCookie)) {
        return apiError("Unauthorized", 401);
    }

    const supabase = getSupabaseServerAdmin();
    
    // Fetch scans that failed safety checks or are explicitly pending review
    const { data: reviews, error } = await supabase
        .from('arbiter_decisions')
        .select(`
            id,
            farmer_id,
            crop_name,
            disease,
            confidence,
            final_status,
            fraud_details,
            is_live_capture,
            review_status,
            scouting_images,
            lat,
            lng,
            created_at,
            farmers (name)
        `)
        // r133 (#103): the column DEFAULT is 'pending' (20260818100000) and
        // saveDecision never sets it — the uppercase filter made every fresh
        // escalation invisible to the only queue that can approve them.
        .or('final_status.eq.REJECTED_BY_SAFETY,review_status.eq.pending')
        .order('created_at', { ascending: false });

    if (error) {
        return apiError(error.message);
    }

    return apiSuccess({ reviews });
}

export async function POST(req: Request) {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE)?.value;

    if (!await verifyAdminSession(sessionCookie)) {
        return apiError("Unauthorized", 401);
    }

    const supabase = getSupabaseServerAdmin();
    const { decisionId, status, notes } = await req.json();

    if (!['APPROVED', 'REJECTED'].includes(status)) {
        return apiError("Invalid status", 400);
    }

    // 1. Update the arbiter decision
    const { error: updateError } = await supabase
        .from('arbiter_decisions')
        .update({
            review_status: status,
            reviewer_notes: notes,
            final_status: status === 'APPROVED' ? 'SAFE' : 'REJECTED_BY_SAFETY'
        })
        .eq('id', decisionId);

    if (updateError) {
        return apiError(updateError.message);
    }

    // 2. If approved, activate the corresponding product
    if (status === 'APPROVED') {
        const { error: productError } = await supabase
            .from('products')
            .update({
                is_active: true,
                arbiter_status: 'VERIFIED'
            })
            .eq('last_scan_id', decisionId);
            
        if (productError) {
            console.warn(`[Review] Could not find/update product for scan ${decisionId}`);
        }
    }

    return apiSuccess();
}
