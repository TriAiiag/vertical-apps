import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { getAuthenticatedUser } from '@/lib/security/auth-utils';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireCustomerSession } from "@/lib/security/route-guards";

/**
 * POST /api/disputes
 * Creates a new sovereign dispute for an order/scan.
 * The buyer identity is resolved from the Supabase session — not the request body.
 *
 * Truth Pass hardening (r118/r119, B1 completed):
 *  - FAIL-CLOSED ownership: the caller must have a customers row AND the
 *    order must carry that customer's id. The earlier guard
 *    (`if (customer && order.customer_id && ...)` skipped the check when
 *    either side was missing — an authenticated user with no customers row
 *    could open a dispute against ANY order and freeze its escrow payout
 *    (release_escrow_to_payout blocks on pending disputes). Both legs are
 *    now required; anything else is a 403.
 *  - buyer_id consistency: disputes.buyer_id is defined in AUTH-UID space
 *    by the RLS policies (20260818100003: SELECT 'buyer_id = auth.uid()',
 *    INSERT WITH CHECK 'buyer_id = auth.uid()'). Both POST write and GET
 *    filter now use session.user.id, aligned with RLS — no mixed ID
 *    spaces anywhere on this route. The customer row is still REQUIRED
 *    for the ownership check (you cannot prove ownership of any order
 *    without one); it just is not the stored buyer identity.
 *  - farmer_id: derived server-side from the order's items
 *    (order_items -> products.farmer_id), never trusted from the body. A
 *    body-supplied farmerId, when present, must match one of the order's
 *    actual farmers — forged attribution is rejected. When absent, the
 *    single farmer of the order is used (this also un-breaks the customer
 *    app's DisputeModal, which historically sent farmerId: undefined and
 *    hit a 400 on every submission). Multi-farmer orders without an
 *    explicit farmerId are rejected with a clear message.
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

        if (!orderId || !complaintText) {
            return apiError('Missing required fields', 400);
        }

        // 2. Resolve the caller's customer record (service-role; RLS-free read)
        const supabase = getSupabaseServerAdmin();
        const { data: customer, error: customerError } = await supabase
            .from('customers')
            .select('id')
            .eq('user_id', user.id)
            .maybeSingle();

        if (customerError) {
            console.error('[DisputeAPI] Customer lookup failed:', customerError);
            return apiError('Could not verify your customer profile.', 500);
        }
        if (!customer) {
            // Fail-closed: no customers row means we cannot prove ownership
            // of ANY order. Do not fall through to an open insert.
            return apiError(
                'No customer profile found for this account. Complete a purchase before disputing.',
                403
            );
        }

        // 3. Verify this order exists and belongs to the caller
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('id, customer_id')
            .eq('id', orderId)
            .maybeSingle();

        if (orderError) {
            console.error('[DisputeAPI] Order lookup failed:', orderError);
            return apiError('Could not verify the order.', 500);
        }
        if (!order) {
            return apiError('Order not found', 404);
        }

        // B1 IDOR Guard — fail-closed on both legs:
        // (a) order.customer_id must be present (legacy/simu orders with
        //     NULL customer_id are not disputable through this route), and
        // (b) it must equal the caller's customers.id.
        if (!order.customer_id || order.customer_id !== customer.id) {
            return apiError('Unauthorized: You can only dispute your own orders', 403);
        }

        // 4. Resolve the farmer server-side from the order's own items.
        //    order_items -> products.farmer_id is the only source of truth;
        //    a body-supplied farmerId must be one of these or it is forged.
        const { data: orderFarmers, error: farmersError } = await supabase
            .from('order_items')
            .select('products!inner(farmer_id)')
            .eq('order_id', orderId);

        if (farmersError) {
            console.error('[DisputeAPI] Farmer lookup failed:', farmersError);
            return apiError('Could not resolve the farmer for this order.', 500);
        }

        // PostgREST embeds the many-to-one products relation as an object
        // (or an array in some client shapes); normalize both.
        type OrderFarmerRow = { products?: { farmer_id?: string } | Array<{ farmer_id?: string }> };
        const rows: OrderFarmerRow[] = (orderFarmers as OrderFarmerRow[] | null) ?? [];
        const farmerIds: string[] = Array.from(
            new Set(
                rows
                    .map((row) => {
                        const p = row.products;
                        return Array.isArray(p) ? p[0]?.farmer_id : p?.farmer_id;
                    })
                    .filter((id): id is string => typeof id === 'string' && id.length > 0)
            )
        );

        if (farmerIds.length === 0) {
            return apiError(
                'This order has no farmer-linked items to dispute. Contact support instead.',
                400
            );
        }

        let resolvedFarmerId: string;
        if (farmerId) {
            if (!farmerIds.includes(farmerId)) {
                // Forged attribution: the named farmer did not sell this order.
                return apiError('Invalid farmer for this order.', 403);
            }
            resolvedFarmerId = farmerId;
        } else if (farmerIds.length === 1) {
            resolvedFarmerId = farmerIds[0];
        } else {
            return apiError(
                'This order spans multiple farmers. Specify which farmer the dispute concerns.',
                400
            );
        }

        // 5. Insert with the server-resolved identity set. buyer_id is the
        //    auth uid — the exact value the RLS INSERT policy's WITH CHECK
        //    and the GET filter below expect.
        const { data, error } = await supabase
            .from('disputes')
            .insert({
                order_id: orderId,
                scan_id: scanId ?? null,
                farmer_id: resolvedFarmerId,
                buyer_id: user.id,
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
 *
 * buyer_id is auth-uid space (see POST above and the RLS policies), so the
 * buyer filter is a direct .eq('buyer_id', session.user.id).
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

    if (isReviewer && farmerId) {
        // Reviewers can query by farmer; buyers can only see their own disputes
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
