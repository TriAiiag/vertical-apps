import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { sendWhatsAppMessage } from '@/lib/integrations/whatsapp';

const STATUS_MESSAGES: Record<string, string> = {
  OUT_FOR_DELIVERY: `🚚 Your order #{{shortId}} is out for delivery! Should arrive within 2-4 hours.`,
  COMPLETED: `✅ Order #{{shortId}} delivered! Thank you for supporting natural farming. 🌿\nRate us: {{siteUrl}}/store/receipt/{{orderId}}`,
  CANCELLED: `❌ Order #{{shortId}} was cancelled. Contact us on WhatsApp for help.`,
};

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
        // r134 (#103): IN_VERIFICATION is a real state between PENDING_HARVEST and
        // HARVESTED (20260826000000 D1) — the dashboard's Move-to flow walks it.
        if (!status || !['HARVESTED', 'IN_VERIFICATION', 'OUT_FOR_DELIVERY', 'COMPLETED'].includes(status)) {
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

        const order = data;
        if (STATUS_MESSAGES[status] && order.customer_phone) {
            const msg = STATUS_MESSAGES[status]
                .replace('{{shortId}}', order.id.slice(-6).toUpperCase())
                .replace('{{orderId}}', order.id)
                .replace('{{siteUrl}}', process.env.NEXT_PUBLIC_SITE_URL || '');
            
            await sendWhatsAppMessage({ to: order.customer_phone, text: msg })
                .catch(err => console.error('[WhatsApp] Status notify failed:', err));
        }

        return apiSuccess({ data });

    } catch (err: any) {
        console.error("[OrderStatusAPI] Unhandled error:", err.message);
        return apiError("Server error");
    }
}
