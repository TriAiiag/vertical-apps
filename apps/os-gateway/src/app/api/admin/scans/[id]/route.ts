import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireReviewerSession } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';

/**
 * PATCH /api/admin/scans/[id]
 * Allows a reviewer to update the review_status of an arbiter decision.
 * Protected: only users with app_metadata.role = 'reviewer' | 'admin' can call this.
 * 
 * Body: { decision: 'approve' | 'reject' | 're_scan_requested', comment?: string }
 */
export async function PATCH(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const result = await requireReviewerSession(req);
    if (result instanceof NextResponse) return result;
    const { user: reviewer } = result;

    const { id: scanId } = await params;
    const { decision, comment, reasonCode } = await req.json();

    const validDecisions = ['approve', 'reject', 're_scan_requested', 'sla_breached'];
    if (!decision || !validDecisions.includes(decision)) {
        return apiError('Invalid decision value', 400);
    }

    const supabase = getSupabaseServerAdmin();

    // 1. Update the arbiter_decision row with the reviewer's decision
    const { data: scan, error: scanError } = await supabase
        .from('arbiter_decisions')
        .update({
            review_status: decision,
            reviewer_id: reviewer.id,
            reviewer_comment: comment ?? null,
            reviewed_at: new Date().toISOString(),
        })
        .eq('id', scanId)
        .select()
        .single();

    if (scanError) {
        console.error('[AdminScans] Supabase error:', scanError);
        return apiError(scanError.message);
    }

    // 2. Log the decision into scan_reviews for audit trail
    await supabase.from('scan_reviews').insert({
        scan_id: scanId,
        reviewer_id: reviewer.id,
        decision,
        reason_code: reasonCode ?? null,
        comment: comment ?? null,
        metadata: { decided_at: new Date().toISOString() }
    });

    return apiSuccess({ scan });
}

/**
 * GET /api/admin/scans/[id]
 * Fetches a single scan for the review inspector panel.
 */
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const result = await requireReviewerSession(req);
    if (result instanceof NextResponse) return result;
    const { user: reviewer } = result;
    void reviewer;

    const { id: scanId } = await params;
    const supabase = getSupabaseServerAdmin();
    const { data, error } = await supabase
        .from('arbiter_decisions')
        .select('*')
        .eq('id', scanId)
        .single();

    if (error) {
        return apiError(error.message, 404);
    }

    return apiSuccess({ scan: data });
}
