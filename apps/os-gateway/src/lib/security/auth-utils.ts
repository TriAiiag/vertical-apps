import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";

/**
 * Resolves the authenticated user from a Supabase JWT Bearer token.
 *
 * This was previously inlined in the disputes route. Any API route
 * that needs to identify the caller from a Bearer token can now
 * import this instead of duplicating the same 10-line block.
 */
export async function getAuthenticatedUser(
    req: NextRequest
): Promise<User | null> {
    const token = req.headers.get("Authorization")?.replace("Bearer ", "");
    if (!token) return null;

    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { global: { headers: { Authorization: `Bearer ${token}` } } }
    );

    const {
        data: { user },
        error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;
    return user;
}
