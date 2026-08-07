import { NextResponse, NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';

export async function POST(req: NextRequest) {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'coupons_apply', 5, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const { code, cartTotal } = await req.json();
        if (!code) {
            return NextResponse.json({ error: "Missing coupon code" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();
        const { data: coupon, error } = await supabase
            .from("coupons")
            .select("*")
            .eq("code", code.toUpperCase())
            .single();

        if (error || !coupon) {
            return NextResponse.json({ error: "Invalid coupon code" }, { status: 400 });
        }

        if (!coupon.is_active) {
            return NextResponse.json({ error: "This coupon is no longer active" }, { status: 400 });
        }

        if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
            return NextResponse.json({ error: "This coupon has expired" }, { status: 400 });
        }

        if (coupon.max_uses !== null && coupon.current_uses >= coupon.max_uses) {
            return NextResponse.json({ error: "This coupon has reached its usage limit" }, { status: 400 });
        }

        if (cartTotal < (coupon.min_order_value || 0)) {
            return NextResponse.json({ error: `Minimum order value of ₹${coupon.min_order_value} required` }, { status: 400 });
        }

        // Calculate discount
        let discountAmount = 0;
        if (coupon.discount_type === 'percentage') {
            discountAmount = cartTotal * (coupon.discount_value / 100);
        } else {
            discountAmount = coupon.discount_value;
        }

        // Ensure discount doesn't exceed total
        if (discountAmount > cartTotal) {
            discountAmount = cartTotal;
        }

        return NextResponse.json({ 
            success: true, 
            discountAmount,
            couponId: coupon.id,
            discountType: coupon.discount_type,
            discountValue: coupon.discount_value
        });
    } catch (e: any) {
        console.error('[CouponApply] Internal error:', e.message);
        return NextResponse.json({ error: 'An internal error occurred. Please try again.' }, { status: 500 });
    }
}
