import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { parseAndValidateJson, z } from '@/lib/security/validation';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { getProduceTeluguName, getProduceCategory } from '@jayeone/shared-logic';

const createProductSchema = z.object({
    farmer_id: z.string().min(3).optional(),
    name: z.string().min(2).max(120),
    name_telugu: z.string().max(120).optional(),
    price_per_unit: z.number().positive().max(50000),
    unit: z.string().max(20).optional(),
    unit_type: z.string().max(20).optional(),
    stock_available: z.number().positive().max(100000),
    image: z.string().nullable().optional(),
    category: z.string().max(60).optional(),
    description: z.string().max(500).nullable().optional(),
    last_scan_id: z.string().optional(),
}).strict();

import { getClientIP } from "@/lib/security/ip-utils";
import { requireFarmerSession, getSupabaseServerClient, hasAdminSession } from "@/lib/security/route-guards";

export const POST = withErrorMonitoring(async (req: NextRequest) => {
    const authResult = await requireFarmerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    try {
        const ip = getClientIP(req);
        
        // 🛡️ Persistent Rate Limit: 10 manual listings per hour
        const isLimited = await checkRateLimit(ip, 'product_create', 10, 3600 * 1000);
        if (isLimited) {
            return apiError('Rate limit exceeded. Try again in an hour.', 429);
        }

        const validation = await parseAndValidateJson(req, createProductSchema);
        if ('response' in validation) return validation.response;
        const {
            farmer_id,
            name,
            price_per_unit,
            unit,
            unit_type,
            stock_available,
            image,
            category,
            description,
            last_scan_id
        } = validation.data;

        // 🛡️ IDOR Check: Ensure caller session user owns the farmer profile (unless admin)
        // r128 (issue #103): dual-channel identity. requireFarmerSession (N-3)
        // authenticates the caller over EITHER the cookie session (web) or the
        // native app's Bearer JWT, but this block previously re-derived identity
        // from the cookie client ONLY — every Bearer-authenticated farmer
        // resolved to sessionUserId=undefined and died at the isOwner gate
        // below with 403 (produce listing dead for the native app). Mirror the
        // N-3 pattern from requireRole: bearer client when the header is
        // present, cookie client otherwise.
        const bearerToken = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null;
        let sessionUserId: string | undefined;
        if (bearerToken) {
            const bearerClient = createClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL!,
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
                { global: { headers: { Authorization: `Bearer ${bearerToken}` } } }
            );
            const { data: { user: bearerUser } } = await bearerClient.auth.getUser();
            sessionUserId = bearerUser?.id;
        } else {
            const supabaseUserClient = await getSupabaseServerClient();
            const { data: { user } } = await supabaseUserClient.auth.getUser();
            sessionUserId = user?.id;
        }

        const supabase = getSupabaseServerAdmin();

        // 1. Resolve farmer record by ID or user_id
        let farmerQuery = supabase.from('farmers').select('id, user_id');
        if (farmer_id?.trim()) {
            farmerQuery = farmerQuery.eq('id', farmer_id.trim());
        } else if (sessionUserId) {
            farmerQuery = farmerQuery.eq('user_id', sessionUserId);
        } else {
            return apiError('Farmer identity missing', 400);
        }

        const { data: farmer, error: farmerError } = await farmerQuery.single();

        if (farmerError || !farmer) {
            return apiError('Invalid farmer identity', 403);
        }

        // Strictly ensure session user owns this farmer record (must match user_id or id) if not admin
        const isOwner = sessionUserId && (farmer.user_id === sessionUserId || farmer.id === sessionUserId);
        if (!isOwner) {
            const isAdmin = await hasAdminSession(req);
            if (!isAdmin) {
                return apiError('Forbidden: You can only list products for your own farm profile.', 403);
            }
        }

        // 🛡️ TRUST ENVELOPE VERIFICATION & MEDIA PROMOTION
        let arbiter_status = 'UNVERIFIED';
        let is_active = false;
        let generatedDescription = description || "";
        let verification_images: string[] = [];
        let market_grade: string | null = null;

        if (last_scan_id) {
            const { data: scan } = await supabase
                .from('arbiter_decisions')
                .select('final_status, confidence, affected_area_pct, scouting_images, disease, farmer_id')
                .eq('id', last_scan_id)
                .single();

            // Verify scan belongs to this farmer if farmer_id exists
            if (scan && (!scan.farmer_id || scan.farmer_id === farmer.id)) {
                const isSafe = (scan.final_status === 'SAFE' || scan.final_status === 'MONITOR') && (scan.confidence || 0) >= 82;
                const areaLow = (scan.affected_area_pct || 0) < 10;
                
                if (isSafe && areaLow) {
                    arbiter_status = 'VERIFIED';
                    is_active = true;
                    verification_images = scan.scouting_images || [];
                    
                    // Phase 7: Storytelling Engine
                    if (!generatedDescription) {
                        const quality = (scan.confidence || 0) > 92 ? "Pristine" : "Resilient";
                        const health = scan.disease ? `monitored for ${scan.disease}` : "verified peak health";
                        generatedDescription = `${quality} ${name} from our verified plots. AI-scanned with ${(scan.confidence || 0).toFixed(0)}% confidence and ${health}. Hand-harvested for the Jayeone Trust Envelope.`;
                    }
                    
                    if ((scan.confidence || 0) >= 90 && (scan.affected_area_pct || 0) < 5) market_grade = 'A';
                    else if ((scan.confidence || 0) >= 80 && (scan.affected_area_pct || 0) < 15) market_grade = 'B';
                    else market_grade = 'C';
                } else {
                    arbiter_status = 'REJECTED_BY_SAFETY';
                }
            }
        }

        // Insert product
        const resolvedTelugu = (validation.data as any).name_telugu || getProduceTeluguName(name.trim());
        const resolvedCategory = category || getProduceCategory(name.trim()) || 'Uncategorized';

        const { data: product, error: insertError } = await supabase
            .from('products')
            .insert([{
                farmer_id: farmer.id,
                name: name.trim(),
                name_telugu: resolvedTelugu,
                price_per_unit,
                original_price: price_per_unit,
                unit_type: unit || unit_type || 'kg',
                stock_available: (stock_available ?? 0) > 0,
                available_quantity: stock_available,
                image,
                category: resolvedCategory,
                description: generatedDescription,
                verification_images,
                market_grade,
                source: 'manual',
                arbiter_status,
                is_active,
                last_scan_id,
                created_at: new Date().toISOString(),
                last_scan_at: new Date().toISOString()
            }])
            .select()
            .single();

        if (insertError) {
            console.error('[Product Create API] DB Error:', insertError);
            return apiError('Failed to create product listing');
        }

        return apiSuccess({ product });

    } catch (err) {
        console.error('[Product Create API] Unexpected Error:', err);
        return apiError('An unexpected error occurred.');
    }
}, { route: '//api/products/create', method: 'POST' });
