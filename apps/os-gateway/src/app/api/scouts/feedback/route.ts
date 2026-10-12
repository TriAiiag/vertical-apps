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
 * withFarmerAuth gate as /api/farmer/orders); the scan must belong to the
 * farmer's session record (enforced by FK + farmer_user_id attribution).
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
        const { error } = await supabase.from('scout_feedback').insert({
            scan_session_id: scan_id,
            farmer_user_id: session.userId,
            helpful,
            source: 'native',
        });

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
