import { NextResponse, NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';
import { requireCustomerOrBearerSession } from '@/lib/security/route-guards';

export async function GET(req: NextRequest) {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'wishlist_read', 20, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const phone = req.nextUrl.searchParams.get("phone");

        if (!phone) {
            return NextResponse.json({ error: "Missing phone" }, { status: 400 });
        }

        const authResult = await requireCustomerOrBearerSession(req);
        if (authResult instanceof NextResponse) return authResult;
        const { user } = authResult;

        if (!user.phone) {
            return NextResponse.json({ error: 'Forbidden: No phone verified' }, { status: 403 });
        }

        const normalizedPhone = phone.replace(/\D/g, '').slice(-10);
        const normalizedCaller = user.phone.replace(/\D/g, '').slice(-10);

        if (normalizedCaller !== normalizedPhone) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const supabase = getSupabaseServerAdmin();
        const { data, error } = await supabase
            .from("wishlists")
            .select("product_id")
            .eq("customer_phone", phone);

        if (error) throw error;
        
        return NextResponse.json({ wishlists: data.map((d: any) => d.product_id) });
    } catch (e: any) {
        console.error("[route] Error:", e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'wishlist_write', 20, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const { phone, productId, action } = await req.json();

        if (!phone || !productId || !action) {
            return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
        }

        const authResult = await requireCustomerOrBearerSession(req);
        if (authResult instanceof NextResponse) return authResult;
        const { user } = authResult;

        if (!user.phone) {
            return NextResponse.json({ error: 'Forbidden: No phone verified' }, { status: 403 });
        }

        const normalizedPhone = phone.replace(/\D/g, '').slice(-10);
        const normalizedCaller = user.phone.replace(/\D/g, '').slice(-10);

        if (normalizedCaller !== normalizedPhone) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const supabase = getSupabaseServerAdmin();

        if (action === 'add') {
            await supabase.from("wishlists").upsert({
                customer_phone: phone,
                product_id: productId
            }, { onConflict: 'customer_phone,product_id' });
        } else if (action === 'remove') {
            await supabase.from("wishlists").delete()
                .eq("customer_phone", phone)
                .eq("product_id", productId);
        }

        return NextResponse.json({ success: true });
    } catch (e: any) {
        console.error("[route] Error:", e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
