// 🔐 SECURITY FIX (P-1): Lazy singleton for getSupabaseServerAdmin().
//
// PROBLEM
//   The original `getSupabaseServerAdmin()` called `createClient(url, key)`
//   on EVERY invocation. In a single API request this is called 3–6 times
//   (auth guard, RPC calls, post-RPC updates, audit logs). Each call:
//     - allocates a new SupabaseClient (GoTrue + Realtime + PostgREST
//       + Storage subsystems),
//     - opens a fresh fetch connection pool,
//     - re-reads env vars on every call.
//   At even modest concurrency (50 req/s × 4 calls/req = 200/s) this
//   burns memory and exhausts HTTP keepalive sockets under load,
//   producing sporadic ECONNRESET on the Supabase REST gateway.
//
// FIX
//   A lazy module-level singleton. The first caller pays the createClient
//   cost; all subsequent callers in the same Node process reuse the
//   cached client. The browser guard and env-var warning logic are
//   preserved verbatim. createClient is invoked INSIDE the function body
//   (NOT at module top-level) so that env vars are available at runtime
//   and the browser guard still fires.
//
// WHY NOT EAGER (module-scope) SINGLETON
//   A module-scope `const _admin = createClient(...)` would:
//     1. Run at BUILD time (Next.js bundles server modules eagerly) when
//        env vars are absent → silent placeholder-credential clients.
//     2. Bypass the `typeof window !== 'undefined'` browser guard before
//        the guard can fire — leaking service-role credentials into a
//        browser bundle if this file is ever imported by a 'use client'
//        component.
//   The lazy pattern below keeps both guards live while caching the
//   client after first use.

import { createClient, SupabaseClient } from "@supabase/supabase-js";

// ─── UNIFIED DB CLIENTS ──────────────────────────────────────────────────────
//
// WHY THIS FILE EXISTS:
//   24 files across the codebase import `getSupabase` which was never exported.
//   This caused a silent TypeError crashing order tracking, admin dashboard,
//   account page, and real-time neighborhood sync on every page load.
//
//   Fix: `getSupabase` is now a named export — an alias for getSupabaseBrowserClient.
//   All 24 call-sites resolve without touching each file individually.
//
// CLIENT RULES — read before adding new DB calls:
//   getSupabaseBrowserClient / getSupabase  → browser only, bound by RLS
//   getSupabaseServerAdmin                  → server only (API routes), bypasses RLS
//   Never call getSupabaseServerAdmin in a component or 'use client' file.
//   Never call getSupabaseBrowserClient in an API route — RLS won't protect you there.
//
// 1. Browser Client (Anon Key, RLS-bound)
let _supabaseBrowser: SupabaseClient<any> | null = null;

export function getSupabaseBrowserClient(): SupabaseClient<any> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder-url.supabase.co";
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key";

    if (!_supabaseBrowser) {
        _supabaseBrowser = createClient(url, key);
    }
    return _supabaseBrowser as any;
}

// ALIAS — resolves the missing export that was crashing 24 files.
// All components calling getSupabase() now resolve correctly.
// Do not remove — check getSupabase() usage before deleting.
export const getSupabase = getSupabaseBrowserClient;

// 🔐 SECURITY FIX (P-1): Lazy singleton cache for the server admin client.
//   See file header for rationale. Lives at module scope so it persists
//   across calls within a single Node process, but createClient itself
//   runs lazily inside the function body (NOT eagerly at module import)
//   so env-var + browser guards remain effective.
let _adminClient: SupabaseClient<any> | null = null;

// 2. Server Admin Client (Service Role Key, bypasses RLS)
// IMPORTANT: Only call inside API routes (server-side).
// This client has full DB write access — never expose to the browser.
export function getSupabaseServerAdmin() {
    if (typeof window !== "undefined") {
        // Hard guard: crashes loud in development, prevents accidental browser use.
        throw new Error(
            "[Supabase] getSupabaseServerAdmin called in the browser. " +
            "Use getSupabaseBrowserClient() in components. " +
            "This client bypasses RLS and must never run client-side."
        );
    }

    // 🔐 SECURITY FIX (P-1): Reuse the cached client on every subsequent
    //   call in this process. The createClient call is the expensive
    //   part (it spins up GoTrue/Realtime/PostgREST subsystems and a
    //   fresh fetch connection pool); caching it eliminates the
    //   per-request allocation cost and prevents socket exhaustion at
    //   scale.
    if (_adminClient) {
        return _adminClient as any;
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder-url.supabase.co";
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-service-key";

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        console.warn("[Supabase] Warning: Missing environment variables for Server Admin client. Using placeholders for build-time safety.");
    }
    // NOTE: Do NOT move this to module scope.
    // Module-level createClient runs at build time and during SSR —
    // before env vars are available — causing silent credential failures.
    // The lazy cache above defers createClient to first runtime call,
    // preserving env-var availability AND caching the result for reuse.
    _adminClient = createClient(url, key);
    return _adminClient as any;
}

// ─── AUTH HELPERS (Browser Client) ──────────────────────────────────────────

export async function signInWithPhone(phone: string) {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signInWithOtp({ phone });
    return { data, error };
}

export async function verifyOtp(phone: string, token: string) {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.verifyOtp({
        phone,
        token,
        type: "sms",
    });
    return { data, error };
}

export async function signInWithGoogle(redirectTo?: string) {
    const safeRedirect = redirectTo ?? (typeof window !== 'undefined' ? `${window.location.origin}/account` : undefined);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
            redirectTo: safeRedirect,
        },
    });
    return { data, error };
}

export async function signOut() {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.signOut();
    return { error };
}

export async function getSession() {
    const supabase = getSupabaseBrowserClient();
    const {
        data: { session },
        error,
    } = await supabase.auth.getSession();
    return { session, error };
}

export async function getUser() {
    const supabase = getSupabaseBrowserClient();
    const {
        data: { user },
        error,
    } = await supabase.auth.getUser();
    return { user, error };
}

// ─── STORAGE HELPERS (Server Admin) ──────────────────────────────────────────

/**
 * Generates a temporary signed URL for private bucket access.
 */
export async function getSignedImageUrl(bucket: string, path: string, expiresIn: number = 3600) {
    const supabase = getSupabaseServerAdmin();
    const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(path, expiresIn);
    return { data, error };
}

/**
 * Uploads a base64 image to the scouting_logs bucket.
 */
export async function uploadScoutingImage(imageBase64: string, filename: string) {
    const supabase = getSupabaseServerAdmin();

    // Remove data:image/jpeg;base64, prefix if present
    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(cleanBase64, 'base64');

    const { data, error } = await supabase.storage
        .from('scouting_logs')
        .upload(filename, buffer, {
            contentType: 'image/jpeg',
            upsert: true
        });

    return { data, error };
}

/**
 * Gets a public URL for an asset in a public bucket.
 */
export function getScoutingPublicUrl(path: string) {
    const supabase = getSupabaseServerAdmin();
    const { data } = supabase.storage.from('scouting_logs').getPublicUrl(path);
    return data.publicUrl;
}
