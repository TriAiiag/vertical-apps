import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { timingSafeCompare } from "@/lib/security/timing-safe-compare";
import { parseAndValidateJson, z } from "@/lib/security/validation";
import { apiSuccess, apiError } from '@/lib/api-utils';

const logPayloadSchema = z.object({
    level: z.enum(["debug", "info", "warn", "error", "critical", "SECURITY"]),
    message: z.string().min(1).max(2000),
    details: z.unknown().optional(),
    source: z.string().max(100).optional(),
}).strict();

/**
 * Jayeone OS: System Logging API
 * Used to persist critical errors and system events to Supabase
 * for production observability.
 */
export async function POST(req: NextRequest) {
    try {
        // 🛡️ SECURITY: Allow internal system calls via shared secret or admin session
        const systemSecret = req.headers.get("x-system-secret");
        
        // Ensure CRON_SECRET is configured before attempting comparison
        if (!process.env.CRON_SECRET) {
            console.error("[Logging] CRON_SECRET is not configured.");
            return apiError("Server misconfigured", 503);
        }

        const isInternalCall = await timingSafeCompare(process.env.CRON_SECRET, systemSecret);

        if (!isInternalCall) {
            const unauthorized = await requireAdminSession(req);
            if (unauthorized) return unauthorized;
        }

        const validation = await parseAndValidateJson(req, logPayloadSchema);
        if ("response" in validation) return validation.response;
        const { level, message, details, source } = validation.data;

        const supabase = getSupabaseServerAdmin();

        const { error: logError } = await supabase
            .from("system_logs")
            .insert([{
                level,
                message: message.trim(),
                details: typeof details === 'object' ? JSON.stringify(details) : details,
                source: source || 'gateway',
                created_at: new Date().toISOString()
            }]);

        if (logError) {
            console.error("[Logging] Failed to write to Supabase:", logError);
            // Don't crash the request if logging fails, but return error
            return apiError("Database logging failed");
        }

        return apiSuccess();

    } catch (err: any) {
        console.error("[Logging] API Error:", err);
        return apiError("Internal server error");
    }
}
