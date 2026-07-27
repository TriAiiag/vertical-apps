import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { normalizePhone } from '@/lib/customers/phone-normalizer';
import { logger } from '@/lib/logging/logger';

const SESSION_COOKIE = "jayeone_admin_session";

/**
 * 🔧 PHASE 0 #2: Customer CRUD API
 *
 * GET  /api/admin/customers?search=phone&area=Narpala
 *      → List customers with optional search/filter
 *
 * POST /api/admin/customers
 *      → Create a single customer (manual quick-add)
 *      → Body: { name, phone, area?, address?, notes? }
 *      → Phone is normalized before insert (prevents duplicate with different formats)
 *      → Returns 409 if phone already exists
 *
 * L2 Hats:
 *   - IDOR Hunter: verifyAdminSession on both GET and POST ✅
 *   - PII Auditor: phone is PII — RLS must restrict customer-role sessions
 *     (admin uses service role key, bypasses RLS — defense in depth via app-layer auth)
 *   - Atomicity: single-row insert, no multi-step state mutation ✅
 */
export async function GET(req: NextRequest) {
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;
    if (!await verifyAdminSession(sessionCookie)) return apiError("Unauthorized", 401);

    const supabaseAdmin = getSupabaseServerAdmin();
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search');
    const area = searchParams.get('area');
    const status = searchParams.get('status');

    let query = supabaseAdmin
        .from('customers')
        .select('id, name, phone, area, address, status, usual_order, notes, last_ordered_at, created_at')
        .order('created_at', { ascending: false })
        .limit(200);

    if (search) {
        // Search by name OR phone (case-insensitive)
        query = query.or(`name.ilike.%${search}%,phone.ilike.%${search}%`);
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
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;
    if (!await verifyAdminSession(sessionCookie)) return apiError("Unauthorized", 401);

    let body: any;
    try {
        body = await req.json();
    } catch {
        return apiError("Invalid JSON payload", 400);
    }

    const { name, phone, area, address, notes } = body;

    // 1. Validate name
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
        return apiError("Customer name is required (min 2 characters).", 400);
    }

    // 2. Normalize + validate phone
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
        return apiError(
            "Invalid phone number. Must be a 10-digit Indian mobile number " +
            "(e.g., 9441500001 or +91 94415 00001).",
            400
        );
    }

    const supabaseAdmin = getSupabaseServerAdmin();

    // 3. Check for duplicate phone (normalized → no format-based dupes)
    const { data: existing } = await supabaseAdmin
        .from('customers')
        .select('id, name')
        .eq('phone', normalizedPhone)
        .maybeSingle();

    if (existing) {
        return apiError(
            `A customer with phone ${normalizedPhone} already exists: ${existing.name}.`,
            409
        );
    }

    // 4. Insert
    const { data: inserted, error: insertError } = await supabaseAdmin
        .from('customers')
        .insert({
            name: name.trim(),
            phone: normalizedPhone,
            area: area?.trim() || null,
            address: address?.trim() || null,
            notes: notes?.trim() || null,
            status: 'active',
        })
        .select('*')
        .single();

    if (insertError) {
        return apiError(`Failed to create customer: ${insertError.message}`, 500);
    }

    logger.info('customer created', { 
        customerId: inserted.id, 
        phone: normalizedPhone, 
        adminId: "admin" // Hardcoded until Phase 1 #10 audit logging
    });

    return apiSuccess({
        customer: inserted,
        message: `Customer ${name.trim()} added with phone ${normalizedPhone}.`
    });
}
