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

    // R2-2: acceptance must be gated as strictly as issuance (verify/route.ts
    // triple-gates the bypass session). NODE_ENV alone is a misconfig-shaped
    // trust root: a prod image run with NODE_ENV=development would otherwise
    // accept a static bearer at the Zero-Trust edge with no flag opt-in.
    if (process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_BYPASS === 'true' && token === 'BYPASS_TOKEN_123') {
        return {
            id: '00000000-0000-0000-0000-000000000000',
            app_metadata: {},
            user_metadata: {},
            aud: 'authenticated',
            created_at: new Date().toISOString()
        } as User;
    }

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
