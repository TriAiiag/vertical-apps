import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireFarmerSession, getSupabaseServerClient } from "@/lib/security/route-guards";
import { checkRateLimit } from '@/lib/security/rate-limit';

export const POST = withErrorMonitoring(async (req: NextRequest) => {
    // Single auth path: farmer session (bearer token or cookie)
    const authResult = await requireFarmerSession(req);
    if (authResult) return authResult;

    try {
        // r128 (issue #103, panel-B N1): dual-channel identity. The native app
        // authenticates via a Bearer JWT (no gateway cookies exist inside the
        // Capacitor WebView), so the previous cookie-only re-derivation 401'd
        // every native activation. Mirror the N-3 requireRole pattern.
        const bearerToken = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null;
        let userId: string | undefined;
        if (bearerToken) {
            const bearerClient = createClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL!,
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
                { global: { headers: { Authorization: `Bearer ${bearerToken}` } } }
            );
            const { data: { user: bearerUser } } = await bearerClient.auth.getUser();
            userId = bearerUser?.id;
        } else {
            const supabaseUserClient = await getSupabaseServerClient();
            const { data: { user } } = await supabaseUserClient.auth.getUser();
            userId = user?.id;
        }
        if (!userId) {
            return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
        }

        // Rate limit: max 10 activations per minute per user (not IP due to CGNAT)
        const isLimited = await checkRateLimit(userId, 'product_activate', 10, 60 * 1000);
        if (isLimited) {
            return NextResponse.json({ error: 'Rate limit exceeded. Please wait before retrying.' }, { status: 429 });
        }

        const { product_id, scan_id } = await req.json();

        if (!product_id || !scan_id) {
            return NextResponse.json({ error: "Product ID and Scan ID are required" }, { status: 400 });
        }

        const supabase = getSupabaseServerAdmin();

        // 1. Fetch current product state and scan decision
        const [productRes, decisionRes] = await Promise.all([
            supabase.from('products').select('*').eq('id', product_id).single(),
            supabase.from('arbiter_decisions').select('*').eq('id', scan_id).single()
        ]);

        const product = productRes.data;
        const decision = decisionRes.data;

        if (!decision || decisionRes.error) {
            console.error('[Product Activate] Scan not found:', scan_id, decisionRes.error);
            return NextResponse.json({ error: "Verification scan not found." }, { status: 404 });
        }

        if (!product || productRes.error) {
            return NextResponse.json({ error: "Product not found." }, { status: 404 });
        }

        // Deterministic Commerce Gate: 
        const isSafe = (decision.final_status === 'SAFE' || decision.final_status === 'MONITOR') && decision.confidence >= 80;

        if (!isSafe) {
            return NextResponse.json({ 
                error: "Verification failed. This crop does not meet the safety requirements for the marketplace.",
                confidence: decision.confidence,
                status: decision.final_status
            }, { status: 403 });
        }

        // Security: ensure the authenticated farmer owns the product.
        // r128 (issue #103, panel-B N1): products.farmer_id references
        // farmers.id — a DIFFERENT id space from auth users — so the previous
        // `product.farmer_id !== user.id` comparison could never match for
        // farmers whose farmers.id differs from their auth user_id (the
        // native app's case). Resolve the caller's farmer row (either id
        // form, mirroring the isOwner gate in products/create) and accept
        // both id spaces.
        const { data: farmerRows } = await supabase
            .from('farmers')
            .select('id, user_id')
            .or(`user_id.eq.${userId},id.eq.${userId}`)
            .limit(1);
        const callerFarmerId = farmerRows?.[0]?.id;
        const ownsProduct = callerFarmerId
            ? (product.farmer_id === callerFarmerId || product.farmer_id === userId)
            : product.farmer_id === userId;
        if (!ownsProduct) {
            return NextResponse.json({ error: "Unauthorized: You do not own this product." }, { status: 403 });
        }
        const ownsScan = !decision.farmer_id
            || decision.farmer_id === callerFarmerId
            || decision.farmer_id === userId;
        if (!ownsScan) {
            return NextResponse.json({ error: "Unauthorized: Scan belongs to a different farmer." }, { status: 403 });
        }

        // 🛡️ Phase 6: Media Promotion & Grade Logic
        const rawScore = decision.confidence;
        const newPurityScore = Number.isFinite(Number(rawScore))
            ? Math.round(Number(rawScore))
            : null;
        const shouldUpdateImage = !product.image || (newPurityScore !== null && newPurityScore > (product.purity_score || 0));
        
        // Re-calculate grade if not stored in decision (Arbiter calculates it in withTrust but maybe didn't persist it yet)
        const affectedArea = Number.isFinite(Number(decision.affected_area_pct)) ? Number(decision.affected_area_pct) : 0;
        const confidenceVal = Number.isFinite(Number(decision.confidence)) ? Number(decision.confidence) : 0;
        let marketGrade = 'C';
        if (confidenceVal >= 90 && affectedArea < 5) marketGrade = 'A';
        else if (confidenceVal >= 80 && affectedArea < 15) marketGrade = 'B';

        // 2. Activate and Promote
        const updates: any = { 
            is_active: true,
            arbiter_status: decision.final_status,
            ...(newPurityScore !== null && { purity_score: newPurityScore }),
            market_grade: marketGrade,
            last_scan_at: new Date().toISOString()
        };

        if (shouldUpdateImage && decision.scouting_images?.length > 0) {
            updates.image = decision.scouting_images[0];
            console.warn(`[Product Activate] Promoting new high-quality image for product ${product_id}`);
        }

        const { data: updatedProduct, error: updateErr } = await supabase
            .from('products')
            .update(updates)
            .eq('id', product_id)
            .select()
            .single();

        if (updateErr) {
            console.error('[Product Activate] DB Update Error:', updateErr);
            return NextResponse.json({ error: "Failed to activate product." }, { status: 500 });
        }

        return NextResponse.json({ success: true, product: updatedProduct });

    } catch (err) {
        console.error('[Product Activate] Unexpected Error:', err);
        return NextResponse.json({ error: "An unexpected error occurred." }, { status: 500 });
    }
}, { route: '//api/products/activate', method: 'POST' });
