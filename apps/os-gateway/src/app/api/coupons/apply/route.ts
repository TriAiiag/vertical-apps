import { NextResponse, NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';
import { requireCustomerSession } from '@/lib/security/route-guards';
import { getSupabaseServerClient } from '@/lib/security/route-guards';
import { Money } from "@/lib/finance/money";
import type { Paise } from "@/lib/finance/types";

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

        const authResult = await requireCustomerSession(req);
        if (authResult) {
            return authResult; 
        }
        // Since requireCustomerSession returns NextResponse | null, we need to get user differently
        // But for per-customer usage, we need a user id. 
        const { data: { user } } = await (await getSupabaseServerClient()).auth.getUser();
        if (!user) {
             return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

        // Per-customer uniqueness check (Security Sprint L)
        const { count: userUses, error: usesError } = await supabase
            .from("discount_code_uses")
            .select("*", { count: 'exact', head: true })
            .eq("code", code.toUpperCase())
            .eq("customer_phone", user.phone || user.id);

        if (usesError) {
            console.error('[CouponApply] Error checking discount_code_uses:', usesError);
            return NextResponse.json({ error: "Error verifying coupon status" }, { status: 500 });
        }

        if (userUses && userUses > 0) {
            return NextResponse.json({ error: "You have already used this coupon" }, { status: 400 });
        }

        if (cartTotal < (coupon.min_order_value || 0)) {
            return NextResponse.json({ error: `Minimum order value of ₹${coupon.min_order_value} required` }, { status: 400 });
        }

        // Calculate discount (r257, GPT r256 residual 2): the preview must
        // show the SAME integer paise the charge path will take. The old
        // float form (cartTotal * value / 100) returned a non-integer paise
        // drift for fractional rates (1.15% of 3000p previewed as
        // 34.499999999999996p while checkout charges the NUMERIC-exact 35p).
        let discountAmount: Paise;
        if (coupon.discount_type === 'percentage') {
            discountAmount = Money.percentageDiscount(cartTotal as Paise, coupon.discount_value || 0);
        } else {
            discountAmount = coupon.discount_value as Paise;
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
