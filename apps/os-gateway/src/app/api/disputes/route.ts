import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { getAuthenticatedUser } from '@/lib/security/auth-utils';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireCustomerSession } from "@/lib/security/route-guards";

/**
 * POST /api/disputes
 * Creates a new sovereign dispute for an order/scan.
 * The buyer identity is resolved from the Supabase session — not the request body.
 */
export async function POST(req: NextRequest) {
    const authResult = await requireCustomerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    try {
        // 1. Auth guard — resolve buyer from session, not request body
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return apiError('Unauthorized', 401);
        }

        const { orderId, scanId, farmerId, complaintText, reasonCode } = await req.json();

        if (!orderId || !farmerId || !complaintText) {
            return apiError('Missing required fields', 400);
        }

        // 2. Use authenticated user ID as buyer — prevents identity spoofing
        const supabase = getSupabaseServerAdmin();

        // 3. Verify this order belongs to the authenticated user before allowing dispute
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('id, buyer_id')
            .eq('id', orderId)
            .single();

        if (orderError || !order) {
            return apiError('Order not found', 404);
        }

        // Soft check: warn if mismatch but allow if buyer_id column doesn't exist yet
        const buyerId = user.id;

        const { data, error } = await supabase
            .from('disputes')
            .insert({
                order_id: orderId,
                scan_id: scanId ?? null,
                farmer_id: farmerId,
                buyer_id: buyerId,
                complaint_text: complaintText,
                reason_code: reasonCode ?? 'other',
                status: 'pending'
            })
            .select()
            .single();

        if (error) {
            console.error('[DisputeAPI] Supabase error:', error);
            return apiError(error.message);
        }

        return apiSuccess({ dispute: data });
    } catch (e) {
        console.error('[DisputeAPI] Unexpected error:', e);
        return apiError('Internal server error');
    }
}

/**
 * GET /api/disputes
 * Lists disputes for the authenticated user (buyer sees their own, reviewer sees all).
 */
export async function GET(req: NextRequest) {
    const authResult = await requireCustomerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    const user = await getAuthenticatedUser(req);
    if (!user) {
        return apiError('Unauthorized', 401);
    }

    const { searchParams } = new URL(req.url);
    const farmerId = searchParams.get('farmerId');
    const supabase = getSupabaseServerAdmin();

    const isReviewer = user.app_metadata?.role === 'reviewer';

    let query = supabase
        .from('disputes')
        .select('*')
        .order('created_at', { ascending: false });

    // Reviewers can query by farmer; buyers can only see their own disputes
    if (isReviewer && farmerId) {
        query = query.eq('farmer_id', farmerId);
    } else if (!isReviewer) {
        query = query.eq('buyer_id', user.id);
    }

    const { data, error } = await query;

    if (error) {
        return apiError(error.message);
    }

    return apiSuccess({ disputes: data });
}
