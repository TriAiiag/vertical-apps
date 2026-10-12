import { NextRequest, NextResponse } from "next/server";
import { withErrorMonitoring } from "@/lib/sentry/error-monitor";
import { headers } from 'next/headers';
import { parseAndValidateJson, z } from "@/lib/security/validation";
import { CheckoutService } from "@/features/checkout/checkout-service";
import { apiError } from '@/lib/api-utils';

const checkoutItemSchema = z.object({
    id: z.string().nullable().optional(),
    name: z.string().min(1).max(160),
    quantity: z.number().int().min(1).max(1000),
    teamPrice: z.number().nonnegative().optional(),
    individualPrice: z.number().nonnegative().optional(),
}).strict();

const checkoutPayloadSchema = z.object({
    customerName: z.string().min(2).max(100),
    customerPhone: z.string().min(10).max(20),
    customerAddress: z.string().min(5).max(500),
    items: z.array(checkoutItemSchema).min(1).max(50),
    // Phase 0a: totalAmount (client display total) and farmerTip are INTEGER
    // PAISA. Tip ceiling 5000p = ₹50 (the storefront's largest preset tip);
    // the old max(1000) bound was rupee-magnitude and would reject every
    // paise tip above ₹10.
    totalAmount: z.number().int().nonnegative(),
    matchedCluster: z.object({ id: z.string().min(1) }).optional().nullable(),
    isApplyingTeamPrice: z.boolean().optional(),
    farmerTip: z.number().int().min(0).max(5000).optional(),
    couponCode: z.string().optional(),
    // r128 (C1 fix): explicit payment method. The web storefront is
    // Pay-on-Harvest (COD) and never sends this field - the service defaults
    // it to 'COD'. The mobile app (Razorpay prepay) must send 'RAZORPAY'
    // explicitly to receive a razorpayOrderId and open the payment sheet.
    // Previously the strict schema rejected the field entirely, so EVERY
    // order (web included) was created as RAZORPAY/PENDING with an orphan
    // Razorpay order the web surface could never pay.
    paymentMethod: z.enum(['RAZORPAY', 'COD']).optional(),
}).strict();

function isAllowedCheckoutOrigin(origin: string, host: string | null): boolean {
    try {
        const originUrl = new URL(origin);
        if (host && originUrl.host === host) return true;

        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
        const allowedOrigins = [
            siteUrl,
            process.env.NODE_ENV !== "production" ? "http://localhost:3000" : null,
            process.env.NODE_ENV !== "production" ? "http://localhost:5173" : null,
        ].filter((v): v is string => Boolean(v));

        return allowedOrigins.some((allowed) => {
            try {
                return new URL(allowed).origin === originUrl.origin;
            } catch {
                return false;
            }
        });
    } catch {
        return false;
    }
}

import { getClientIP } from "@/lib/security/ip-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const POST = withErrorMonitoring(async (req: NextRequest) => {
    // 🔧 BATCH 2 FIX: Removed requireCustomerSession — the web storefront uses COD
    // (Pay on Harvest) model where customers provide name+phone+address in the form.
    // Phone-based identity is sufficient for vegetable delivery. Auth is still
    // enforced for the mobile app (which sends Bearer token via useCustomerApp.ts).
    // Rate limiting prevents abuse.
    const ip = getClientIP(req);
    const isLimited = await checkRateLimit(ip, 'checkout', 5, 60 * 1000); // 5 checkouts/min
    if (isLimited) {
        return apiError("Too many checkout attempts. Please wait.", 429);
    }

    try {
        const head = await headers();
        const origin = head.get('origin');
        const host = head.get('host');
        const idempotencyKey = head.get('idempotency-key');

        if (idempotencyKey) {
            try {
                const { Redis } = await import('@upstash/redis');
                const redis = Redis.fromEnv();
                const lockKey = `lock:checkout:${idempotencyKey}`;
                // SETNX lock with 10s TTL — Stripe pattern
                const acquired = await redis.set(lockKey, 'locked', { nx: true, ex: 10 });
                if (!acquired) {
                    return apiError("A checkout is already processing. Please wait a moment and try again.", 409);
                }
            } catch (lockErr) {
                console.warn('[Checkout] Redis lock failed, relying on fallback db cache:', lockErr);
            }
        }

        // 🛡️ CSRF/Origin protection
        if (!origin || !isAllowedCheckoutOrigin(origin, host)) {
            console.warn(`[Checkout] CSRF Attempt blocked. Origin: ${origin}, Host: ${host}. IP: ${ip}`);
            return apiError("Cross-site request blocked.", 403);
        }

        const validation = await parseAndValidateJson(req, checkoutPayloadSchema);
        if ('response' in validation) {
            return validation.response;
        }

        const result = await CheckoutService.processCheckout({
            ...validation.data,
            items: validation.data.items,
            farmerTip: validation.data.farmerTip || 0,
            isApplyingTeamPrice: validation.data.isApplyingTeamPrice || false,
            clientTotal: validation.data.totalAmount,
            ip,
            idempotencyKey,
            couponCode: validation.data.couponCode
        });

        return NextResponse.json(result.response, { status: result.status });

    } catch (err: any) {
        console.error("[Checkout] Controller Error:", err);
        
        if (err.details === 'OOS01') {
            return NextResponse.json({ 
                success: false, 
                error: err.message, 
                code: "OOS01", 
                failedProductId: err.hint 
            }, { status: 400 });
        }

        const isClientError = err.message.includes("membership") || err.message.includes("available");
        return apiError(
            err.message || "Checkout failed. Please check your data.",
            isClientError ? 400 : 500
        );
    }
}, { route: '/api/orders/checkout', method: 'POST' });
