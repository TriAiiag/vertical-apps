import { NextRequest } from 'next/server';
import { checkRateLimit, refundRateLimit } from "@/lib/security/rate-limit";
import { verifyCSRF } from '@/lib/security/csrf';
import { verifyAdminSession } from '@/lib/security/route-guards';

export class SecurityService {
    /**
     * Orchestrates rate limiting for the Arbiter API.
     * Returns an error message if limited, otherwise null.
     */
    static async checkArbiterRateLimits(ip: string, farmerId: string): Promise<string | null> {
        // Bypass rate limits for localhost and simulation runs
        if (process.env.IS_SIMULATION === 'true' || ip === '::1' || ip === '127.0.0.1') {
            return null;
        }

        // 3 calls per minute per IP
        const isIpLimited = await checkRateLimit(ip, 'arbiter_ip', 3, 60 * 1000);
        if (isIpLimited) {
            return "Too many scans. Please wait a minute.";
        }

        // 10 calls per farmer per hour
        if (farmerId !== "unregistered") {
            const isFarmerLimited = await checkRateLimit(farmerId, 'arbiter_farmer', 10, 60 * 60 * 1000);
            if (isFarmerLimited) {
                return "Hourly scan limit reached. Please try again in an hour.";
            }
        }

        return null;
    }

    /**
     * Refunds rate limit tokens on internal failure.
     */
    static async refundArbiterRateLimits(ip: string, farmerId: string): Promise<void> {
        try {
            // NOTE: refundRateLimit is currently a no-op with Upstash sliding windows.
            // Tokens burned by this request will NOT be refunded.
            // Impact: a failed arbiter scan still counts against the rate limit.
            // TODO: Consider implementing a custom Redis counter if refunds are needed.
            await refundRateLimit(ip, 'arbiter_ip');
            if (farmerId !== 'unregistered') {
                // NOTE: refundRateLimit is a no-op (Upstash limitation). Tokens are not refunded.
                await refundRateLimit(farmerId, 'arbiter_farmer');
            }
        } catch (refundErr) {
            console.error('[SecurityService] Rate limit refund failed:', refundErr);
        }
    }

    /**
     * Verifies if the request is an emergency override attempt by an admin.
     */
    static async verifyEmergencyOverride(req: NextRequest, body: any, ip: string): Promise<{ isAllowed: boolean, error?: string }> {
        const sessionCookie = (await req.cookies).get("jayeone_admin_session")?.value;
        const isAdmin = await verifyAdminSession(sessionCookie);
        const emergency_override = isAdmin && body.emergency_override === true;

        if (emergency_override) {
            const isCSRFValid = await verifyCSRF(req);
            if (!isCSRFValid) {
                console.warn(`[SecurityService] 🛡️ CSRF Blocked override attempt from IP: ${ip}`);
                return { isAllowed: false, error: "CSRF verification failed." };
            }
            return { isAllowed: true };
        }

        return { isAllowed: false };
    }
}
