import { NextResponse, NextRequest } from "next/server";
import { withErrorMonitoring } from "@/lib/sentry/error-monitor";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';
import { requireCustomerOrBearerSession } from '@/lib/security/route-guards';

export const GET = withErrorMonitoring(async (req: NextRequest) => {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'address_read', 20, 60_000)) {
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
        const query = supabase.from("address_book").select("*").eq("customer_phone", phone);

        const { data, error } = await query
            .order("is_default", { ascending: false })
            .order("created_at", { ascending: false });

        if (error) throw error;
        
        return NextResponse.json({ addresses: data });
    } catch (e: any) {
        console.error("[route] Error:", e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}, { route: '/api/address', method: 'GET' });

export const POST = withErrorMonitoring(async (req: NextRequest) => {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'address_write', 10, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const { customer_phone, name, phone, address, is_default } = await req.json();
        if (!customer_phone || !phone || !address || !name) {
            return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
        }

        const authResult = await requireCustomerOrBearerSession(req);
        if (authResult instanceof NextResponse) return authResult;
        const { user } = authResult;

        if (!user.phone) return NextResponse.json({ error: 'Forbidden: No phone verified' }, { status: 403 });
        
        const normalizedPhone = customer_phone.replace(/\D/g, '').slice(-10);
        const normalizedCaller = user.phone.replace(/\D/g, '').slice(-10);
        
        if (normalizedCaller !== normalizedPhone) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const supabase = getSupabaseServerAdmin();

        if (is_default) {
            await supabase.from("address_book").update({ is_default: false }).eq("customer_phone", customer_phone);
        }

        const { data, error } = await supabase.from("address_book").insert({
            customer_phone,
            name,
            phone,
            address,
            is_default: is_default || false
        }).select().single();

        if (error) throw error;

        return NextResponse.json({ success: true, address: data });
    } catch (e: any) {
        console.error("[route] Error:", e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}, { route: '/api/address', method: 'POST' });

export const DELETE = withErrorMonitoring(async (req: NextRequest) => {
    try {
        const ip = getClientIP(req);
        if (await checkRateLimit(ip, 'address_write', 10, 60_000)) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
        }

        const { customer_phone, id } = await req.json();
        if (!id || !customer_phone) {
            return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
        }

        const authResult = await requireCustomerOrBearerSession(req);
        if (authResult instanceof NextResponse) return authResult;
        const { user } = authResult;

        if (!user.phone) return NextResponse.json({ error: 'Forbidden: No phone verified' }, { status: 403 });
        
        const normalizedPhone = customer_phone.replace(/\D/g, '').slice(-10);
        const normalizedCaller = user.phone.replace(/\D/g, '').slice(-10);
        
        if (normalizedCaller !== normalizedPhone) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const supabase = getSupabaseServerAdmin();
        const query = supabase.from("address_book").delete().eq("id", id).eq("customer_phone", customer_phone);
        
        const { error } = await query;

        if (error) throw error;

        return NextResponse.json({ success: true });
    } catch (e: any) {
        console.error("[route] Error:", e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}, { route: '/api/address', method: 'DELETE' });
