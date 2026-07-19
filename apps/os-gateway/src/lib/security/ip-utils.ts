import { NextRequest } from "next/server";

/**
 * Secure IP Resolution Utility
 * 
 * Prioritizes infrastructure-authenticated headers that cannot be spoofed by clients:
 * `req.ip` (Vercel) -> `cf-connecting-ip` (Cloudflare) -> `x-real-ip` (Nginx).
 * Safely extracts the values using optional chaining to prevent TypeError crashes.
 * Explicitly warns that parsing `x-forwarded-for` directly in the Edge runtime is 
 * insecure without infrastructure-level proxy validation.
 */
export function getClientIP(req: NextRequest): string {
    // 1. Highest priority: `req.ip` provided securely by Vercel Edge runtime.
    const vercelIp = (req as any).ip;
    if (vercelIp) {
        return vercelIp;
    }

    // 2. Cloudflare trusted header
    const cfIp = req.headers?.get?.("cf-connecting-ip");
    if (cfIp) {
        return cfIp;
    }

    // 3. Nginx trusted header
    const nginxIp = req.headers?.get?.("x-real-ip");
    if (nginxIp) {
        return nginxIp;
    }

    // Default fallback - DO NOT blindly parse x-forwarded-for without socket validation!
    return "127.0.0.1";
}
