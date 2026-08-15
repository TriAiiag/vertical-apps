/**
 * Startup Environment Variable Validation
 * 
 * Next.js calls this file's `register()` function once during server initialization.
 * The server will throw and refuse to start if any required env var is missing.
 * This prevents silent serving of broken routes caused by missing configuration.
 * 
 * Required env vars:
 *   - NEXT_PUBLIC_SUPABASE_URL: Supabase project URL
 *   - NEXT_PUBLIC_SUPABASE_ANON_KEY: Supabase anon/public key
 *   - SUPABASE_SERVICE_ROLE_KEY: Supabase service role key (server-only)
 *   - ADMIN_SESSION_SECRET: JWT secret for admin session signing
 *   - CRON_SECRET: Secret for authenticating cron job requests
 *
 * Optional but recommended:
 *   - SYSTEM_AUDIT_SECRET: Separate secret for internal audit log calls (falls back to CRON_SECRET if unset)
 */
export async function register() {
    // In CI or test environments, supply safe dummy defaults if unset so webserver smoke tests can boot
    if (process.env.CI || process.env.NODE_ENV === 'test') {
        process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder-url.supabase.co';
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
        process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-key';
        process.env.ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || 'ci-admin-secret-at-least-32-chars-long';
        process.env.CRON_SECRET = process.env.CRON_SECRET || 'ci-cron-secret';
    }

    const required: string[] = [
        'NEXT_PUBLIC_SUPABASE_URL',
        'NEXT_PUBLIC_SUPABASE_ANON_KEY',
        'SUPABASE_SERVICE_ROLE_KEY',
        'ADMIN_SESSION_SECRET',
        'CRON_SECRET',
    ];

    const missing = required.filter(k => !process.env[k]);
    if (missing.length > 0) {
        throw new Error(
            `[Startup] Missing required environment variables: ${missing.join(', ')}. ` +
            `Server cannot start safely. Check your .env.local file.`
        );
    }

    // Warn (not crash) if SYSTEM_AUDIT_SECRET is not set — will fallback to CRON_SECRET
    if (!process.env.SYSTEM_AUDIT_SECRET) {
        console.warn(
            '[Startup] SYSTEM_AUDIT_SECRET is not set. ' +
            'Audit logs will use CRON_SECRET as fallback. ' +
            'Set SYSTEM_AUDIT_SECRET in .env.local to separate these concerns.'
        );
    }

    console.warn('[Startup] All required environment variables verified.');
}
