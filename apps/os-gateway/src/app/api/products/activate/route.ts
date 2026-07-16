import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireAdminSession } from "@/lib/security/route-guards";

export async function POST(req: NextRequest) {
    const authResult = await requireAdminSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    try {
        // 🛡️ AUTH GUARD: Require a valid Supabase session
        const authHeader = req.headers.get('Authorization');
        const token = authHeader?.replace('Bearer ', '');
        if (!token) {
            return NextResponse.json({ error: "Authentication required." }, { status: 401 });
        }

        const supabase = getSupabaseServerAdmin();
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        if (authError || !user) {
            return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
        }

        const { product_id, scan_id } = await req.json();

        if (!product_id || !scan_id) {
            return NextResponse.json({ error: "Product ID and Scan ID are required" }, { status: 400 });
        }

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

        // Security: ensure farmer owns the product
        if (product.farmer_id !== decision.farmer_id) {
            return NextResponse.json({ error: "Unauthorized: Farmer ownership mismatch." }, { status: 403 });
        }

        // 🛡️ Phase 6: Media Promotion & Grade Logic
        const newPurityScore = Math.round(decision.confidence);
        const shouldUpdateImage = !product.image || (newPurityScore > (product.purity_score || 0));
        
        // Re-calculate grade if not stored in decision (Arbiter calculates it in withTrust but maybe didn't persist it yet)
        const affectedArea = decision.affected_area_pct || 0;
        let marketGrade = 'C';
        if (decision.confidence >= 90 && affectedArea < 5) marketGrade = 'A';
        else if (decision.confidence >= 80 && affectedArea < 15) marketGrade = 'B';

        // 2. Activate and Promote
        const updates: any = { 
            is_active: true,
            arbiter_status: decision.final_status,
            purity_score: newPurityScore,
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
}
