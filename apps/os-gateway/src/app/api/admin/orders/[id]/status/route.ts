import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';

const SESSION_COOKIE = "jayeone_admin_session";

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id: orderId } = await params;
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;

    if (!await verifyAdminSession(sessionCookie)) {
        return apiError("Unauthorized", 401);
    }

    try {
        const { status } = await req.json();

        // Fix: Removed 'DELIVERED'. Must use 'COMPLETED'.
        if (!status || !['HARVESTED', 'OUT_FOR_DELIVERY', 'COMPLETED'].includes(status)) {
            return apiError("Invalid status", 400);
        }

        const supabaseAdmin = getSupabaseServerAdmin();

        // 2. Update status via Service Role (bypasses REVOKE update constraint)
        const { data, error } = await supabaseAdmin
            .from('orders')
            .update({ status })
            .eq('id', orderId)
            .select()
            .single();

        if (error) {
            console.error("[OrderStatusAPI] Error updating order:", error.message);
            return apiError(error.message);
        }

        return apiSuccess({ data });

    } catch (err: any) {
        console.error("[OrderStatusAPI] Unhandled error:", err.message);
        return apiError("Server error");
    }
}
