import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { parseAndValidateJson, z } from '@/lib/security/validation';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { getClientIP } from "@/lib/security/ip-utils";
import { requireCustomerSession } from "@/lib/security/route-guards";

export const dynamic = 'force-dynamic';

function normalizeIndianPhone(phone: string): string {
    return phone.replace(/\s+/g, '').replace(/^\+91/, '');
}

function isValidPhone(phone: string): boolean {
    return /^[6-9]\d{9}$/.test(phone);
}

export async function POST(req: NextRequest) {
    const authResult = await requireCustomerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    try {
        // 🛡️ SECURITY: Rate limit to prevent PII enumeration via phone number
        const ip = getClientIP(req);
        const isLimited = await checkRateLimit(ip, 'order_status_lookup', 5, 60 * 1000); // 5 per minute
        if (isLimited) {
            return apiError('Too many requests. Please try again later.', 429);
        }

        const validation = await parseAndValidateJson(
            req,
            z.object({
                phone: z.string().min(10).max(20),
            }).strict()
        );
        if ('response' in validation) return validation.response;
        const phone = normalizeIndianPhone(validation.data.phone);

        if (!phone || !isValidPhone(phone)) {
            return apiError('Valid phone number required.', 400);
        }

        const supabase = getSupabaseServerAdmin();

        // Find customer by phone
        // 🔐 NEW-S1 FIX (audit 2026-09-03): query the REAL column
        // `phone_number` (UNIQUE, populated, indexed). The old `.eq('phone')`
        // matched only NULLs — the vestigial `phone` column added in
        // 20260818100004 has never been populated — so this lookup ALWAYS
        // returned "no orders yet" for every real customer. This was a
        // silent customer-facing feature breakage.
        // `.single()` would error on 0 rows; keep tolerant semantics with
        // `.maybeSingle()` so "not found" stays a non-error.
        const { data: customer } = await supabase
            .from('customers')
            .select('id')
            .eq('phone_number', phone)
            .maybeSingle();

        if (!customer) {
            // Not found is not an error — customer may not have ordered yet
            return apiSuccess({ order: null, orders: [] });
        }

        // Fetch active order (latest non-COMPLETED) AND full history in parallel
        const [activeOrderResult, historyResult] = await Promise.all([
            supabase
                .from('orders')
                .select('id, status, total_amount, created_at')
                .eq('customer_id', customer.id)
                .not('status', 'eq', 'COMPLETED')
                .order('created_at', { ascending: false })
                .limit(1)
                .single(),
            supabase
                .from('orders')
                .select('id, status, total_amount, created_at')
                .eq('customer_id', customer.id)
                .order('created_at', { ascending: false })
                .limit(20),
        ]);

        const { data: order, error: orderError } = activeOrderResult;
        const { data: orders } = historyResult;

        if (orderError && orderError.code !== 'PGRST116') {
            // PGRST116 = "no rows found" — not a real error
            console.error('[Orders Status] DB Error:', orderError);
            return apiError('Failed to fetch order.');
        }

        return apiSuccess({
            order: order || null,
            orders: orders || [],
        });

    } catch (err) {
        console.error('[Orders Status] Unexpected Error:', err);
        return apiError('Internal error.');
    }
}

/**
 * Backward compatibility guard — reject PII-exposing GET requests.
 */
export async function GET() {
    return apiError('Use POST with JSON body.', 405);
}
