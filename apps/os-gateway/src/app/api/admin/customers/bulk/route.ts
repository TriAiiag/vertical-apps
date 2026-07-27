import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { normalizePhone } from '@/lib/customers/phone-normalizer';
import { logger } from '@/lib/logging/logger';

const SESSION_COOKIE = "jayeone_admin_session";

interface BulkCustomerInput {
    name?: string;
    phone?: string;
    area?: string;
    address?: string;
    notes?: string;
}

interface BulkImportResult {
    inserted: number;
    skipped_duplicate: number;
    skipped_invalid: number;
    errors: Array<{ row: number; name?: string; phone?: string; reason: string }>;
    inserted_customers: Array<{ name: string; phone: string }>;
}

/**
 * 🔧 PHASE 0 #2: Bulk Customer Import API (CSV/JSON)
 *
 * POST /api/admin/customers/bulk
 * Body: { customers: [{ name, phone, area?, address?, notes? }, ...] }
 *
 * - Normalizes all phone numbers before insert (prevents format-based dupes)
 * - Skips duplicates (phone already exists in DB OR appears earlier in this batch)
 * - Skips invalid rows (bad phone, missing name) with error reason in response
 * - Does NOT use a SQL transaction — each insert is independent so one failure
 *   doesn't block the rest. This is intentional: for 190 customers, we want
 *   partial success + a report of what failed, not all-or-nothing.
 *
 * Second-Order Thinker:
 *   Move 1: Brother uploads 190-row CSV → bulk endpoint processes all
 *   Move 2: Returns { inserted: 180, skipped_duplicate: 5, skipped_invalid: 5, errors: [...] }
 *   Move 3: Brother reviews errors, fixes the 5 invalid rows, re-uploads those 5
 *   Move 4: Second upload → 5 inserted, 0 errors (the 180 are skipped as duplicates)
 *   Move 5: CSV template download feature (future) — ensures correct column order
 */
export async function POST(req: NextRequest) {
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;
    if (!await verifyAdminSession(sessionCookie)) return apiError("Unauthorized", 401);

    let body: any;
    try {
        body = await req.json();
    } catch {
        return apiError("Invalid JSON payload", 400);
    }

    const { customers } = body;

    if (!Array.isArray(customers) || customers.length === 0) {
        return apiError("Request body must include 'customers' array with at least 1 entry.", 400);
    }

    if (customers.length > 500) {
        return apiError("Maximum 500 customers per bulk import. Split your CSV and try again.", 400);
    }

    const supabaseAdmin = getSupabaseServerAdmin();

    // 1. Fetch all existing phones to check duplicates (single query, not N queries)
    const { data: existingCustomers } = await supabaseAdmin
        .from('customers')
        .select('phone');
    const existingPhones = new Set(
        (existingCustomers || []).map((c: any) => c.phone)
    );

    // 2. Process each row
    const result: BulkImportResult = {
        inserted: 0,
        skipped_duplicate: 0,
        skipped_invalid: 0,
        errors: [],
        inserted_customers: [],
    };

    // Track phones seen in THIS batch (prevents intra-batch duplicates)
    const batchPhones = new Set<string>();
    const rowsToInsert: Array<{ name: string; phone: string; area: string | null; address: string | null; notes: string | null; status: string }> = [];

    for (let i = 0; i < customers.length; i++) {
        const row = customers[i] as BulkCustomerInput;
        const rowNum = i + 2; // +2 because row 1 is the CSV header

        // Validate name
        if (!row.name || typeof row.name !== 'string' || row.name.trim().length < 2) {
            result.skipped_invalid++;
            result.errors.push({
                row: rowNum,
                name: row.name,
                phone: row.phone,
                reason: 'Missing or invalid name (min 2 characters)',
            });
            continue;
        }

        // Normalize + validate phone
        const normalizedPhone = normalizePhone(row.phone);
        if (!normalizedPhone) {
            result.skipped_invalid++;
            result.errors.push({
                row: rowNum,
                name: row.name,
                phone: row.phone,
                reason: `Invalid phone number: "${row.phone}". Must be 10-digit Indian mobile.`,
            });
            continue;
        }

        // Check duplicate in DB
        if (existingPhones.has(normalizedPhone)) {
            result.skipped_duplicate++;
            continue;
        }

        // Check duplicate within this batch
        if (batchPhones.has(normalizedPhone)) {
            result.skipped_duplicate++;
            result.errors.push({
                row: rowNum,
                name: row.name,
                phone: normalizedPhone,
                reason: 'Duplicate phone within this batch (appears earlier in the CSV)',
            });
            continue;
        }

        // Valid — queue for insert
        batchPhones.add(normalizedPhone);
        rowsToInsert.push({
            name: row.name.trim(),
            phone: normalizedPhone,
            area: row.area?.trim() || null,
            address: row.address?.trim() || null,
            notes: row.notes?.trim() || null,
            status: 'active',
        });
    }

    // 3. Bulk insert all valid rows (single DB call)
    if (rowsToInsert.length > 0) {
        const { data: inserted, error: insertError } = await supabaseAdmin
            .from('customers')
            .insert(rowsToInsert)
            .select('name, phone');

        if (insertError) {
            return apiError(`Bulk insert failed: ${insertError.message}`, 500);
        }

        if (inserted) {
            result.inserted = inserted.length;
            result.inserted_customers = inserted;

            // Log the batch import
            logger.info('bulk customers imported', { 
                insertedCount: inserted.length, 
                adminId: "admin" // Hardcoded until Phase 1 #10 audit logging
            });
        }
    }

    return apiSuccess({
        ...result,
        message: `Import complete: ${result.inserted} added, ${result.skipped_duplicate} duplicates skipped, ${result.skipped_invalid} invalid rows skipped.`
    });
}
