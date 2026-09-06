import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { normalizePhone } from '@/lib/customers/phone-normalizer';

/**
 * 🔐 SECURITY FIX (P-3, AUDIT-CORRECTED 2026-09-03): Bulk Customer Import
 *
 * THREE defects fixed in one pass (the Phase-7 zip fixed only the first):
 *
 *  1. OOM (the Phase-7 diagnosis — REAL):
 *     The original did `.select('phone')` with NO where-clause — the ENTIRE
 *     customers table was loaded into Node memory on every import. At 1M
 *     customers that is an OOM. Fix: `.in('phone_number', batchPhones)` —
 *     only the incoming batch is checked. (PostgREST upper-bounds `in()`
 *     filters, and the route already caps batches at 500.)
 *
 *  2. WRONG COLUMN (the Phase-7 zip MISSED this — carried into their fix):
 *     The customers table stores phone data in `phone_number` (init schema,
 *     UNIQUE NOT NULL). A vestigial `phone` column was added later
 *     (20260818100004) and is NEVER populated — every `.eq('phone')` /
 *     `.in('phone', …)` on customers has been a silent no-op since.
 *     Their Phase-7 "fixed" route queried `.in('phone', batchPhones)` —
 *     a dedupe check that can never match anything. This route queries
 *     `phone_number`. (A backfill migration 20260825000012 additionally
 *     syncs the vestigial column so legacy readers keep working.)
 *
 *  3. PHANTOM INSERT KEYS (pre-existing, also missed):
 *     The original inserted `{ name, phone, notes, … }` — but the table's
 *     columns are `full_name` / `phone_number`, and `customers.notes` does
 *     not exist. Every bulk insert ever attempted has failed with a
 *     PostgREST "column not found" error. This route inserts real columns.
 *
 * Regressions in the Phase-7 zip deliberately NOT carried over:
 *  - `normalizePhone` is KEPT (their zip dropped it → +91/0999999999-style
 *    variants would slip past dedupe and then trip the UNIQUE constraint,
 *    failing the whole batch).
 *  - intra-batch duplicate detection is KEPT (their zip dropped it →
 *    a CSV containing the same phone twice would fail the whole batch
 *    on the phone_number UNIQUE constraint instead of skipping one row).
 *  - structured per-row error reporting is KEPT (their zip flattened it
 *    to bare strings, breaking the admin UI contract of the original).
 */

const MAX_BATCH = 500;

interface BulkCustomerInput {
    name?: string;
    phone?: string;
    area?: string;
    address?: string;
    notes?: string; // accepted for API compatibility; NOT persisted (no such column)
}

interface BulkImportResult {
    inserted: number;
    skipped_duplicate: number;
    skipped_invalid: number;
    errors: Array<{ row: number; name?: string; phone?: string; reason: string }>;
    [key: string]: unknown;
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

    const { customers } = body;

    if (!Array.isArray(customers) || customers.length === 0) {
        return apiError("Request body must include 'customers' array with at least 1 entry.", 400);
    }

    if (customers.length > MAX_BATCH) {
        return apiError(`Maximum ${MAX_BATCH} customers per bulk import. Split your CSV and try again.`, 400);
    }

    const supabaseAdmin = getSupabaseServerAdmin();

    // 1. Normalize every phone FIRST (so the dedupe query uses canonical form).
    const normalizedRows = customers.map((row: BulkCustomerInput) => ({
        ...row,
        normalizedPhone: normalizePhone(row.phone),
    }));

    const batchPhones = Array.from(
        new Set(
            normalizedRows
                .map((r: any) => r.normalizedPhone)
                .filter((p: string | null): p is string => Boolean(p))
        )
    );

    // 2. 🔐 P-3 FIX: check ONLY the incoming batch against the REAL column.
    //    Before: `.select('phone')` → full table load (OOM) on a column that
    //    is always NULL (dedupe was a no-op anyway).
    //    After:  `.in('phone_number', batchPhones)` → ≤500-row lookup on the
    //    indexed, actually-populated column (idx_customers_phone).
    const existingPhones = new Set<string>();
    if (batchPhones.length > 0) {
        const { data: existingCustomers, error: existingError } = await supabaseAdmin
            .from('customers')
            .select('phone_number')
            .in('phone_number', batchPhones);

        if (existingError) {
            return apiError(`Failed to check duplicates: ${existingError.message}`, 500);
        }
        for (const c of existingCustomers || []) {
            if (c.phone_number) existingPhones.add(c.phone_number);
        }
    }

    // 3. Process rows (validate → normalize → dedupe against DB AND batch).
    const result: BulkImportResult = {
        inserted: 0,
        skipped_duplicate: 0,
        skipped_invalid: 0,
        errors: [],
    };

    const batchSeen = new Set<string>();
    const rowsToInsert: Array<{
        full_name: string;
        phone_number: string;
        area: string | null;
        address: string | null;
        status: string;
    }> = [];

    for (let i = 0; i < normalizedRows.length; i++) {
        const row = normalizedRows[i] as BulkCustomerInput & { normalizedPhone: string | null };
        const rowNum = i + 2; // +2: row 1 is the CSV header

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

        if (!row.normalizedPhone) {
            result.skipped_invalid++;
            result.errors.push({
                row: rowNum,
                name: row.name,
                phone: row.phone,
                reason: `Invalid phone number: "${row.phone}". Must be 10-digit Indian mobile.`,
            });
            continue;
        }

        if (existingPhones.has(row.normalizedPhone)) {
            result.skipped_duplicate++;
            continue;
        }

        if (batchSeen.has(row.normalizedPhone)) {
            result.skipped_duplicate++;
            result.errors.push({
                row: rowNum,
                name: row.name,
                phone: row.normalizedPhone,
                reason: 'Duplicate phone within this batch (appears earlier in the CSV)',
            });
            continue;
        }

        batchSeen.add(row.normalizedPhone);
        rowsToInsert.push({
            full_name: row.name.trim(),
            phone_number: row.normalizedPhone,
            area: row.area?.trim() || null,
            address: row.address?.trim() || null,
            status: 'active',
        });
    }

    // 4. Single batch insert (one DB call, real column names).
    //    NOTE: `notes` is intentionally NOT inserted — customers.notes does
    //    not exist in any migration. The original route's `notes` key is part
    //    of why its inserts always failed.
    if (rowsToInsert.length > 0) {
        const { data: inserted, error: insertError } = await supabaseAdmin
            .from('customers')
            .insert(rowsToInsert)
            .select('id, full_name, phone_number');

        if (insertError) {
            // The phone_number UNIQUE constraint is the final backstop. If it
            // fires here, report per-batch failure honestly rather than 200.
            return apiError(`Bulk insert failed: ${insertError.message}`, 500);
        }
        result.inserted = inserted?.length ?? rowsToInsert.length;
    }

    return apiSuccess(result);
}
