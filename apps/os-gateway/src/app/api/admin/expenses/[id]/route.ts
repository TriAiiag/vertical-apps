import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from "@/lib/api-utils";

const SESSION_COOKIE = "jayeone_admin_session";

/**
 * 🔧 FEATURE v9 Option B: Delete Platform Expense
 * DELETE /api/admin/expenses/[id] -> removes an expense entry if entered by mistake
 */
export async function DELETE(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;
    if (!await verifyAdminSession(sessionCookie)) return apiError("Unauthorized", 401);

    const supabaseAdmin = getSupabaseServerAdmin();
    const { error: deleteError } = await supabaseAdmin
        .from('platform_expenses')
        .delete()
        .eq('id', id);

    if (deleteError) {
        return apiError(`Failed to delete expense: ${deleteError.message}`, 500);
    }

    return apiSuccess({ message: "Expense deleted successfully." });
}
