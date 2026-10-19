import { NextRequest } from "next/server";

/**
 * Secure IP Resolution Utility — W1 r180 rewrite (r179 Seat D F3 + Shadow D M3).
 *
 * Ground truth (Vercel official request-header contract):
 *   - `x-forwarded-for` / `x-vercel-forwarded-for` / `x-real-ip` are ALL set
 *     by the platform to the connecting client's public IP. Client-supplied
 *     `x-forwarded-for` values are OVERWRITTEN by Vercel specifically to
 *     prevent IP spoofing (non-Enterprise; Trusted-Proxy is an Enterprise
 *     feature that would re-enable forwarding).
 *   - `(req as any).ip` is dead: Next 15 removed `req.ip` (this deployment
 *     runs 15.5.27).
 *
 * The pre-r180 order (`req.ip` → `cf-connecting-ip` → `x-real-ip` →
 * `"127.0.0.1"`) never read a platform-managed header, so on this
 * Vercel-direct deployment (no Cloudflare in front — live-verified r179,
 * no `cf-ray`) every honest client collapsed into the shared `127.0.0.1`
 * bucket: a de-facto GLOBAL 5/min checkout ceiling trivially exhaustible
 * by anyone, 15/min kb_search, admin-auth bucket shared with the real
 * admin. Forged `cf-connecting-ip` values simultaneously got private
 * buckets (rate-limit evasion).
 *
 * New order: platform-managed first (unforgeable), proxy-convention headers
 * last (forgeable while that proxy is not actually in front).
 */
export function getClientIP(req: NextRequest): string {
    // 1. Vercel-managed. x-vercel-forwarded-for keeps Vercel's own view even
    //    if an additional proxy layer rewrites x-forwarded-for; take the
    //    leftmost entry of the chain (standard client position).
    const vff = req.headers?.get?.("x-vercel-forwarded-for");
    if (vff) {
        const first = vff.split(",")[0].trim();
        if (first) return first;
    }

    const xff = req.headers?.get?.("x-forwarded-for");
    if (xff) {
        const first = xff.split(",")[0].trim();
        if (first) return first;
    }

    // 2. Vercel also sets x-real-ip identical to x-forwarded-for (docs);
    //    listed after the forwarded-for pair for determinism.
    const realIp = req.headers?.get?.("x-real-ip");
    if (realIp) {
        const first = realIp.split(",")[0].trim();
        if (first) return first;
    }

    // 3. Cloudflare-specific — client-forgeable while no Cloudflare proxy
    //    fronts this deployment. Kept last so a future CF deployment can
    //    simply promote it (CF overwrites this header when actually present).
    const cfIp = req.headers?.get?.("cf-connecting-ip");
    if (cfIp) {
        const first = cfIp.split(",")[0].trim();
        if (first) return first;
    }

    // 4. Unknown topology (local dev / undetermined). Distinct sentinel so
    //    the shared-bucket condition stays visible in rate-limit logs.
    return "127.0.0.1";
}
