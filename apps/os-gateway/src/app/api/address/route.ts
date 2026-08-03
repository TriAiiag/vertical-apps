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
            .from("address_book")
            .select("*")
            .eq("session_id", sessionId)
            .order("is_default", { ascending: false })
            .order("created_at", { ascending: false });

        if (error) throw error;
        
        return NextResponse.json({ addresses: data });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const { sessionId, name, phone, address, is_default } = await req.json();
        if (!sessionId || !name || !phone || !address) {
            return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();

        // If setting as default, unset others for this session
        if (is_default) {
            await supabase.from("address_book").update({ is_default: false }).eq("session_id", sessionId);
        }

        const { data, error } = await supabase.from("address_book").insert({
            session_id: sessionId,
            name,
            phone,
            address,
            is_default: is_default || false
        }).select().single();

        if (error) throw error;

        return NextResponse.json({ success: true, address: data });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest) {
    try {
        const { sessionId, id } = await req.json();
        if (!sessionId || !id) {
            return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();
        const { error } = await supabase.from("address_book").delete()
            .eq("id", id)
            .eq("session_id", sessionId);

        if (error) throw error;

        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
