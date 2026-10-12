import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { parseAndValidateJson, z } from '@/lib/security/validation';
import { apiSuccess, apiError } from '@/lib/api-utils';

const createProductSchema = z.object({
    farmer_id: z.string().min(3).optional(),
    name: z.string().min(2).max(120),
    // r128 (C-b1): RUPEES from the mobile UI, converted to paise below.
    // Cap 5000 = Rs 5,000/unit - the migration sane band (500000p) ceiling;
    // the old 50000 bound was inherited from the paise-side web route and
    // would have allowed Rs 50,000 listings once semantics flipped to rupees.
    price_per_unit: z.number().positive().max(5000),
    unit: z.string().max(20).optional(),
    unit_type: z.string().max(20).optional(),
    stock_available: z.number().positive().max(100000),
    image: z.string().nullable().optional(),
    category: z.string().max(60).optional(),
    description: z.string().max(500).nullable().optional(),
    last_scan_id: z.string().optional(),
}).strict();

import { getClientIP } from "@/lib/security/ip-utils";
import { requireFarmerSession, requireUserSession, hasAdminSession } from "@/lib/security/route-guards";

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

        // r128 (price-unit fix): the mobile ListingPortal collects price in
        // RUPEES ("Price per KG"), but products.price_per_unit is the INTEGER
        // PAISE contract (checkout server totals, discounts and refunds all
        // read paise). Convert once here: a farmer entering 40 is stored as
        // 4000p. Previously it was stored as 40p (0.40 rupees) - a 100x
        // underpricing on every mobile listing.
        const pricePaise = Math.round(price_per_unit * 100);

        // 🛡️ IDOR Check: Ensure caller session user owns the farmer profile (unless admin)
        // r128 (F2 fix): resolve the caller from EITHER the cookie session (web
        // dashboard) or the Bearer JWT (mobile app). The previous cookie-only
        // derivation made every Bearer-authenticated mobile listing fail the
        // owner check (403), because sessionUserId was always undefined while
        // requireFarmerSession had already validated the same Bearer token.
        const authUser = await requireUserSession(req);
        const sessionUserId = 'user' in authUser ? authUser.user.id : null;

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
        const { data: product, error: insertError } = await supabase
            .from('products')
            .insert([{
                farmer_id: farmer.id,
                name: name.trim(),
                price_per_unit: pricePaise,
                original_price: pricePaise,
                unit_type: unit || unit_type || 'kg',
                stock_available: (stock_available ?? 0) > 0,
                available_quantity: stock_available,
                image,
                category: category || 'Uncategorized',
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
