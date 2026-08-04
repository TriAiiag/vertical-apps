import { NextResponse, NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';

export async function GET(req: NextRequest) {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'address_read', 20, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const sessionId = req.nextUrl.searchParams.get("sessionId");
        const phone = req.nextUrl.searchParams.get("phone");

        if (!sessionId && !phone) {
            return NextResponse.json({ error: "Missing sessionId or phone" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();
        let query = supabase.from("address_book").select("*");
        
        if (phone) {
            query = query.eq("phone", phone);
        } else {
            query = query.eq("session_id", sessionId);
        }

        const { data, error } = await query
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
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'address_write', 10, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const { sessionId, name, phone, address, is_default } = await req.json();
        if (!phone || !address || !name) {
            return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();

        // If setting as default, unset others for this session/phone
        if (is_default) {
            if (phone) {
                await supabase.from("address_book").update({ is_default: false }).eq("phone", phone);
            } else if (sessionId) {
                await supabase.from("address_book").update({ is_default: false }).eq("session_id", sessionId);
            }
        }

        const { data, error } = await supabase.from("address_book").insert({
            session_id: sessionId || phone, // Fallback to phone if sessionId not provided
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
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'address_write', 10, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const { sessionId, phone, id } = await req.json();
        if (!id || (!sessionId && !phone)) {
            return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();
        let query = supabase.from("address_book").delete().eq("id", id);
        
        if (phone) {
            query = query.eq("phone", phone);
        } else {
            query = query.eq("session_id", sessionId);
        }
        
        const { error } = await query;

        if (error) throw error;

        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
