import { NextResponse, NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
    try {
        const sessionId = req.nextUrl.searchParams.get("sessionId");
        if (!sessionId) {
            return NextResponse.json({ error: "Missing sessionId" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();
        const { data, error } = await supabase
            .from("wishlists")
            .select("product_id")
            .eq("session_id", sessionId);

        if (error) throw error;
        
        return NextResponse.json({ wishlists: data.map((d: any) => d.product_id) });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const { sessionId, productId, action } = await req.json();
        if (!sessionId || !productId || !action) {
            return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();

        if (action === 'add') {
            await supabase.from("wishlists").upsert({
                session_id: sessionId,
                product_id: productId
            }, { onConflict: 'session_id,product_id' });
        } else if (action === 'remove') {
            await supabase.from("wishlists").delete()
                .eq("session_id", sessionId)
                .eq("product_id", productId);
        }

        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
