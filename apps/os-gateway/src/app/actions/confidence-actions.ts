"use server"

import { cookies } from "next/headers";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import {
    verifyAdminSession,
    getSupabaseServerClient,
} from "@/lib/security/route-guards";

/**
 * PHASE 4.6.0: CONFIDENCE BURN-IN
 * Reinforces biological formulas with high-integrity field detections.
 *
 * R457-2 (T4): this Server Action performs a privileged (service-role)
 * upsert and is reachable by direct POST independent of the /admin page
 * layout guard (Next.js App Router layout redirects do not gate Server
 * Action invocations). Authorization is therefore enforced INSIDE the
 * action, fail-closed, BEFORE any service-role client is obtained.
 */

const ADMIN_SESSION_COOKIE = "jayeone_admin_session";
const LABEL_MAX_LENGTH = 200;

/**
 * Fail-closed authorization for the burn-in action. No weaker fallback:
 *   1. Legacy signed cookie `jayeone_admin_session`, verified by
 *      verifyAdminSession (HMAC + role 'admin' + 8h freshness), OR
 *   2. Supabase session (anon-key, RLS-bound SSR client) with
 *      profiles.role === 'admin' ONLY. The canonical profiles.role CHECK
 *      admits customer|farmer|admin|reviewer
 *      (supabase/migrations/20260730000000_init_schema.sql:4-8); 'OPERATOR'
 *      is unrepresentable on a migration-matched database and is not
 *      accepted here (R459-2). This is deliberately stricter than the
 *      /admin layout guard, whose pre-existing 'OPERATOR' string is out
 *      of scope for this action.
 * Any error or missing configuration denies access.
 */
async function requireOperator(): Promise<boolean> {
    // 1. Legacy signed cookie
    try {
        const cookieStore = await cookies();
        const legacyCookie = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
        if (await verifyAdminSession(legacyCookie)) {
            return true;
        }
    } catch {
        // fall through to the Supabase path; deny at the end on failure
    }

    // 2. Supabase session + RBAC role (RLS-bound client, NOT service role)
    try {
        const supabase = await getSupabaseServerClient();
        const {
            data: { user },
        } = await supabase.auth.getUser();
        if (!user) return false;
        const { data: profile } = await supabase
            .from("profiles")
            .select("role")
            .eq("id", user.id)
            .single();
        return profile?.role === "admin";
    } catch {
        return false;
    }
}

export async function burnConfidenceToDB(label: string, score: number) {
    // ── Authorization (fail closed, BEFORE service-role access) ──
    const authorized = await requireOperator();
    if (!authorized) {
        console.warn("[Burn-in] Denied: unauthorized caller.");
        return { success: false, reason: "Unauthorized." };
    }

    // ── Input validation (fail closed) ──
    if (typeof label !== "string") {
        return { success: false, reason: "Invalid label." };
    }
    const normalizedLabel = label.trim();
    if (
        normalizedLabel.length === 0 ||
        normalizedLabel.length > LABEL_MAX_LENGTH
    ) {
        return { success: false, reason: "Invalid label." };
    }
    if (typeof score !== "number" || !Number.isFinite(score)) {
        return { success: false, reason: "Confidence out of range for burn-in." };
    }
    if (score < 0.90) {
        return { success: false, reason: "Confidence too low for burn-in." };
    }
    if (score > 1.0) {
        return { success: false, reason: "Confidence out of range for burn-in." };
    }

    const supabase = getSupabaseServerAdmin();

    console.warn(`[Burn-in] Reinforcing formula for ${normalizedLabel} with score ${score}...`);

    const { data, error } = await supabase
        .from('biological_formulas')
        .upsert({
            target_signal: normalizedLabel,
            confidence_score: score,
            last_verified_at: new Date().toISOString(),
            status: 'MASTER_VERIFIED'
        }, { onConflict: 'target_signal' });

    if (error) {
        console.error("[Burn-in] Error updating formula:", error);
        return { success: false, error };
    }

    return { success: true, data };
}
