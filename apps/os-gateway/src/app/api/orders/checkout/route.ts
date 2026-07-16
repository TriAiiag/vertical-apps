import { NextRequest, NextResponse } from "next/server";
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
    totalAmount: z.number().nonnegative(),
    matchedCluster: z.object({ id: z.string().min(1) }).optional().nullable(),
    isApplyingTeamPrice: z.boolean().optional(),
    farmerTip: z.number().min(0).max(1000).optional(),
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
import { requireCustomerSession } from "@/lib/security/route-guards";

export async function POST(req: NextRequest) {
    const authResult = await requireCustomerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    try {
        const head = await headers();
        const origin = head.get('origin');
        const host = head.get('host');
        const ip = getClientIP(req);
        const idempotencyKey = head.get('idempotency-key');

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
            idempotencyKey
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
}
