import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { ExpenseCategory } from "@/lib/pnl/pnl-logic";

const SESSION_COOKIE = "jayeone_admin_session";
const VALID_CATEGORIES: ExpenseCategory[] = ['PROCUREMENT', 'FUEL', 'PACKAGING', 'OTHER'];

/**
 * 🔧 FEATURE v9 Option B: Platform Expenses Logging API
 * GET /api/admin/expenses -> list platform expenses with date filtering
 * POST /api/admin/expenses -> create a new platform expense with amount > 0 validation
 */
export async function GET(req: NextRequest) {
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;
    if (!await verifyAdminSession(sessionCookie)) return apiError("Unauthorized", 401);

    const { searchParams } = new URL(req.url);
    const since = searchParams.get('since');
    const until = searchParams.get('until');

    const supabaseAdmin = getSupabaseServerAdmin();
    let query = supabaseAdmin
        .from('platform_expenses')
        .select('*')
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false });

    if (since) {
        query = query.gte('expense_date', since);
    }
    if (until) {
        query = query.lte('expense_date', until);
    }

    const { data, error } = await query;
    if (error) {
        return apiError(`Failed to fetch expenses: ${error.message}`, 500);
    }

    return apiSuccess({ expenses: data || [] });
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

    const { category, amount, description, expense_date } = body;

    // L0 Gate requirement: validation that amount is positive (amount > 0)
    const numAmount = Number(amount);
    if (!numAmount || isNaN(numAmount) || numAmount <= 0 || !Number.isInteger(numAmount) || numAmount > 10000000) {
        return apiError("Invalid expense amount. Must be a positive integer greater than 0.", 400);
    }

    const normalizedCat = typeof category === 'string' ? category.toUpperCase() as ExpenseCategory : 'OTHER';
    if (!VALID_CATEGORIES.includes(normalizedCat)) {
        return apiError(`Invalid expense category. Must be one of: ${VALID_CATEGORIES.join(', ')}`, 400);
    }

    const targetDate = expense_date || new Date().toISOString().split('T')[0];

    const supabaseAdmin = getSupabaseServerAdmin();
    const { data: inserted, error: insertError } = await supabaseAdmin
        .from('platform_expenses')
        .insert({
            category: normalizedCat,
            amount: numAmount,
            description: description || null,
            expense_date: targetDate,
            created_by: 'admin'
        })
        .select('*')
        .single();

    if (insertError || !inserted) {
        return apiError(`Failed to save expense: ${insertError?.message || 'Database error'}`, 500);
    }

    return apiSuccess({ expense: inserted, message: "Expense logged successfully." });
}
