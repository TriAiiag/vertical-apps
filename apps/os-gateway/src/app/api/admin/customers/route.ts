import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { normalizePhone } from '@/lib/customers/phone-normalizer';

/**
 * 🔐 SECURITY FIX (NEW-S1 customers schema drift, audit 2026-09-03):
 *
 * RED-TEAM FINDING (not in any prior register): this route has NEVER worked
 * against the actual schema. It was written against an imagined CRM-style
 * schema (name / phone / notes / usual_order / last_ordered_at) while the
 * real customers table (20260730000000_init_schema.sql) uses:
 *
 *     full_name TEXT NOT NULL
 *     phone_number TEXT NOT NULL UNIQUE
 *     (no name, no notes, no usual_order, no last_ordered_at — ever;
 *      a vestigial `phone` column added in 20260818100004 is never populated)
 *
 * Consequences before this fix:
 *   - GET (list):  PostgREST 400 "column customers.name does not exist"
 *                  → every admin customer list load failed.
 *   - POST (create): insert keys `name`/`phone`/`notes` are phantom columns
 *                  → every admin customer create failed.
 *   - Dupe check:  `.eq('phone', …)` matches only NULLs → never fired;
 *                  the 409 friendly path was dead code.
 *   - Search:      `.or('name.ilike…, phone.ilike…')` on phantom columns.
 *
 * This corrected route reads/writes the REAL columns. PostgREST select
 * aliases (`full_name:name`) keep the OLD response key names intact, so any
 * existing API consumer sees the shape it was written against.
 */

export async function GET(req: NextRequest) {
    const unauthorized = await requireAdminSession(req);
    if (unauthorized) return unauthorized;

    const supabaseAdmin = getSupabaseServerAdmin();
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search');
    const area = searchParams.get('area');
    const status = searchParams.get('status');

    // 🔐 NEW-S1 FIX: real columns; aliases preserve legacy response keys.
    let query = supabaseAdmin
        .from('customers')
        .select('id, full_name:name, phone_number:phone, area, address, status, total_orders, total_spent, loyalty_points, created_at')
        .order('created_at', { ascending: false })
        .limit(200);

    if (search) {
        // Search real columns; keep it index-friendly.
        query = query.or(`full_name.ilike.%${search}%,phone_number.ilike.%${search}%`);
    }
    if (area) {
        query = query.eq('area', area);
    }
    if (status) {
        query = query.eq('status', status);
    }

    const { data, error } = await query;
    if (error) return apiError(`Failed to fetch customers: ${error.message}`, 500);

    return apiSuccess({ customers: data || [] });
}

export async function POST(req: NextRequest) {
    const unauthorized = await requireAdminSession(req);
    if (unauthorized) return unauthorized;

    let body: any;
    try {
        body = await req.json();
    } catch {
        return apiError("Invalid JSON payload", 400);
    }

    const { name, phone, area, address, notes } = body;

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
        return apiError("Customer name is required (min 2 characters).", 400);
    }

    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
        return apiError(
            "Invalid phone number. Must be a 10-digit Indian mobile number " +
            "(e.g., 9441500001 or +91 94415 00001).",
            400
        );
    }

    const supabaseAdmin = getSupabaseServerAdmin();

    // 🔐 NEW-S1 FIX: dedupe against the REAL, populated, indexed column.
    // (The old `.eq('phone', …)` was a guaranteed no-op → dead 409 path.)
    const { data: existing } = await supabaseAdmin
        .from('customers')
        .select('id, full_name')
        .eq('phone_number', normalizedPhone)
        .maybeSingle();

    if (existing) {
        return apiError(
            `A customer with phone ${normalizedPhone} already exists: ${existing.full_name}.`,
            409
        );
    }

    // 🔐 NEW-S1 FIX: insert REAL column keys. `notes` is accepted in the
    // body for API compatibility but deliberately not persisted —
    // customers.notes does not exist in any migration and silently adding
    // a PII notes column is a schema decision, not a bug fix.
    const { data: inserted, error: insertError } = await supabaseAdmin
        .from('customers')
        .insert({
            full_name: name.trim(),
            phone_number: normalizedPhone,
            area: area?.trim() || null,
            address: address?.trim() || null,
            status: 'active',
        })
        // Aliases keep the legacy response shape for existing consumers.
        .select('id, full_name:name, phone_number:phone, area, address, status, created_at')
        .single();

    if (insertError) {
        return apiError(`Failed to create customer: ${insertError.message}`, 500);
    }

    return apiSuccess({
        customer: inserted,
        message: `Customer ${name.trim()} added with phone ${normalizedPhone}.`
    });
}
