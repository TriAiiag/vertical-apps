import { NextResponse, NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';

export async function GET(req: NextRequest) {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'wishlist_read', 20, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const sessionId = req.nextUrl.searchParams.get("sessionId");
        const phone = req.nextUrl.searchParams.get("phone");
        const identifier = phone || sessionId;

        if (!identifier) {
            return NextResponse.json({ error: "Missing sessionId or phone" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();
        const { data, error } = await supabase
            .from("wishlists")
            .select("product_id")
            .eq("session_id", identifier);

        if (error) throw error;
        
        return NextResponse.json({ wishlists: data.map((d: any) => d.product_id) });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'wishlist_write', 20, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const { sessionId, phone, productId, action } = await req.json();
        const identifier = phone || sessionId;

        if (!identifier || !productId || !action) {
            return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();

        if (action === 'add') {
            await supabase.from("wishlists").upsert({
                session_id: identifier,
                product_id: productId
            }, { onConflict: 'session_id,product_id' });
        } else if (action === 'remove') {
            await supabase.from("wishlists").delete()
                .eq("session_id", identifier)
                .eq("product_id", productId);
        }

        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
