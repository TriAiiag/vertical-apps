import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';
import { withFarmerAuth } from '@/lib/security/with-auth';
import { parseAndValidateJson, z } from '@/lib/security/validation';

/**
 * POST /api/scouts/feedback  { scan_id: uuid, helpful: boolean }
 *
 * r133 (#103): the farmer app's thumbs-up/down on scan verdicts has POSTed
 * here since it was built — to a route that never existed. "Thank you!"
 * was theater over a 404. Auth is the farmer session (the same
 * withFarmerAuth gate as /api/farmer/orders). The FK enforces that the
 * decision row EXISTS; farmer_user_id attributes the feedback (panel-E
 * note: ownership of the decision by this farmer is NOT enforced — the
 * id is an unguessable UUID and the row is a boolean, so the residual
 * risk is a farmer vouching for someone else's scan).
 */
const feedbackSchema = z.object({
    scan_id: z.string().uuid(),
    helpful: z.boolean(),
}).strict();

export const POST = withFarmerAuth(async (session, req) => {
    try {
        const ip = getClientIP(req as NextRequest);
        const isLimited = await checkRateLimit(ip, 'scout_feedback', 20, 60 * 1000);
        if (isLimited) return apiError('Rate limit exceeded.', 429);

        const validation = await parseAndValidateJson(req, feedbackSchema);
        if ('response' in validation) return validation.response;
        const { scan_id, helpful } = validation.data;

        const supabase = getSupabaseServerAdmin();
        // Panel-E r133: upsert, not insert — a thumbs-up corrected to
        // thumbs-down must update the same row, not 500 on the unique
        // index (the migration comment promised "re-tap updates").
        const { error } = await supabase.from('scout_feedback').upsert({
            arbiter_decision_id: scan_id,
            farmer_user_id: session.userId,
            helpful,
            source: 'native',
        }, { onConflict: 'arbiter_decision_id,farmer_user_id' });

        if (error) {
            console.error('[POST /api/scouts/feedback]', error.message);
            return apiError('Could not save feedback right now.', 500);
        }

        return apiSuccess({ saved: true });
    } catch (err: any) {
        console.error('[POST /api/scouts/feedback]', err.message);
        return apiError(err.message || 'Failed to save feedback.');
    }
});
