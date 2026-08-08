import { NextResponse, NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';

export async function POST(req: NextRequest) {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'discount_validate', 5, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const body = await req.json();
        const { code, orderTotal } = body;

        if (!code || orderTotal === undefined) {
            return NextResponse.json({ error: 'Missing code or orderTotal' }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();
        const { data, error } = await supabase.rpc('validate_discount', {
            p_code: code,
            p_order_total: orderTotal
        });

        if (error) {
            console.error('[Discount Validate] RPC error:', error);
            return NextResponse.json({ error: 'Failed to validate discount' }, { status: 500 });
        }

        // Normalize RPC output to canonical shape the frontend expects
        const normalized = {
            is_valid: data?.valid ?? data?.is_valid ?? false,
            discount_amount: data?.discount_amount ?? 0,
            reason: data?.reason ?? null,
        };
        return NextResponse.json(normalized);
    } catch (e: any) {
        console.error('[Discount Validate] Error:', e);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
