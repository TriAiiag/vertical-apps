import { NextRequest, NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { ArbiterService } from '@/features/arbiter/arbiter-service';

import { getClientIP } from '@/lib/security/ip-utils';
import { requireFarmerSession } from "@/lib/security/route-guards";

/**
 * JAYEONE ARBITER API (Hardened)
 * 
 * This route acts as a thin controller, delegating all domain logic 
 * to the feature-level ArbiterService.
 */
export async function POST(req: NextRequest) {
    const authResult = await requireFarmerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    const ip = getClientIP(req);
    const { checkRateLimit } = await import('@/lib/security/rate-limit');
    const isLimited = await checkRateLimit(ip, 'ai_routes_ip', 10, 60 * 1000);
    if (isLimited) {
      return NextResponse.json({ error: "Too many scans (max 10/hr). Try again later." }, { status: 429 });
    }

    try {
        const head = new Headers(req.headers);
        const ip = getClientIP(req);
        
        // Parse body once and delegate
        const body = await req.json();
        
        return await ArbiterService.processRequest(req, body, ip);
    } catch (err: any) {
        console.error('[Arbiter] Controller Error:', err);
        return NextResponse.json(
            { success: false, error: "Invalid request payload." }, 
            { status: 400 }
        );
    }
}
