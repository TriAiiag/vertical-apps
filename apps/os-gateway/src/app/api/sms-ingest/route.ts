import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { apiSuccess, apiError } from '@/lib/api-utils';

/**
 * SMS Ingest Webhook
 * Receives compressed harvest metadata from the Native App via SMS Gateway (Twilio/MSG91).
 * This enables 'Ghost Sync' where data can reach the cloud even without an internet connection.
 */
export async function POST(req: NextRequest) {
    try {
        // 🛡️ SECURITY: Verify the request comes from a known SMS gateway
        // Twilio sends X-Twilio-Signature; MSG91 sends a shared secret header.
        // We use a simple shared secret approach for gateway-agnostic support.
        const incomingSecret = req.headers.get('x-sms-gateway-secret');
        const expectedSecret = process.env.SMS_GATEWAY_SECRET;

        if (!expectedSecret) {
            console.error('[SMS-Ingest] FATAL: SMS_GATEWAY_SECRET environment variable is not set.');
            return apiError('Gateway misconfigured');
        }

        if (incomingSecret !== expectedSecret) {
            console.warn(`[SMS-Ingest] Unauthorized ingest attempt. Header: ${incomingSecret?.substring(0, 6)}...`);
            return apiError('Unauthorized', 401);
        }

        const payload = await req.json();
        const { from, body } = payload;

        if (!from || !body) {
            return apiError('Missing from/body', 400);
        }

        console.warn(`[SMS-Ingest] Received payload from ${from}: ${body.substring(0, 20)}...`);

        // 1. Decode base64 metadata
        let metadata;
        try {
            const rawBody = body.startsWith('JAYEONE:') ? body.slice(8) : body;
            const decoded = Buffer.from(rawBody, 'base64').toString('utf-8');
            metadata = JSON.parse(decoded);
        } catch (e) {
            console.error("[route] Error:", e);
            return apiError('Malformed payload', 400);
        }

        const supabase = getSupabaseServerAdmin();

        // 2. Identify farmer by phone number
        const { data: farmer } = await supabase
            .from('farmers')
            .select('id')
            .eq('phone_number', from)
            .single();

        if (!farmer) {
            console.warn(`[SMS-Ingest] Unknown sender: ${from}`);
            return apiError('Farmer not registered for SMS sync', 403);
        }

        // 3. Queue the scan for the Arbiter
        // Note: Images are missing in SMS mode, so Arbiter will flag for 'RE_SCAN_WITH_DATA' 
        // or process using only GPS/Notes if context allows.
        const { error: insertError } = await supabase
            .from('arbiter_decisions')
            .insert([{
                id: metadata.id || crypto.randomUUID(),
                farmer_id: farmer.id,
                status: 'MONITOR',
                final_status: 'PENDING_IMAGE_SYNC',
                diagnosis_basis: `SMS Fallback: ${metadata.notes || 'No notes'}`,
                farmer_message: "We received your SMS scan. Advice is being prepared based on your notes. Full analysis will complete when your photos sync.",
                scouting_images: [],
                metadata: {
                    ...metadata,
                    sync_source: 'sms_fallback',
                    ingest_ts: new Date().toISOString()
                }
            }]);

        if (insertError) {
            console.error('[SMS-Ingest] DB Error:', insertError);
            return apiError('Internal persistence fault');
        }

        return apiSuccess({ message: 'SMS Vault Item Queued' });

    } catch (err) {
        console.error('[SMS-Ingest] Fatal Error:', err);
        return apiError('Unexpected ingest failure');
    }
}
