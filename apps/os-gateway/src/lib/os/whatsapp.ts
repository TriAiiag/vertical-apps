/**
 * JAYEON OS — Tracked WhatsApp Outbound Dispatcher (WO-A / A4)
 *
 * Routes all WhatsApp sends through a persistent failure-tracking wrapper.
 * In case of failure:
 *   1. Records failure in public.notification_failures (audit log).
 *   2. For critical order statuses (ORDER_CONFIRMED, OUT_FOR_DELIVERY, COMPLETED),
 *      attempts FCM push fallback for authenticated recipients.
 */

import { createHash } from 'crypto';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { sendWhatsAppMessage, WhatsAppMessage } from '@/lib/integrations/whatsapp';
import { NotificationSender } from '@/lib/services/notification-sender';

export interface SendWhatsAppWithTrackingParams {
    orderId?: string | null;
    to: string;
    text?: string;
    template?: WhatsAppMessage['template'];
    status?: string | null;
    customerUserId?: string | null;
    shortId?: string | null;
}

export interface SendWhatsAppResult {
    success: boolean;
    failureLogged?: boolean;
    fcmFallbackAttempted?: boolean;
    error?: string;
}

const CRITICAL_STATUSES = new Set(['ORDER_CONFIRMED', 'OUT_FOR_DELIVERY', 'COMPLETED']);

export async function sendTrackedWhatsApp(params: SendWhatsAppWithTrackingParams): Promise<SendWhatsAppResult> {
    try {
        const sent = await sendWhatsAppMessage({
            to: params.to,
            text: params.text,
            template: params.template,
        });

        if (sent) {
            return { success: true };
        }

        // WhatsApp failed — record failure in notification_failures
        const payloadStr = params.text || JSON.stringify(params.template || {});
        const payloadDigest = createHash('sha256').update(payloadStr).digest('hex').substring(0, 32);

        const supabase = getSupabaseServerAdmin();
        const { error: insertError } = await supabase.from('notification_failures').insert({
            order_id: params.orderId || null,
            channel: 'WHATSAPP',
            payload_digest: payloadDigest,
            reason: 'WHATSAPP_SEND_FAILED',
        });

        if (insertError) {
            console.error('[TrackedWhatsApp] Failed to record notification failure:', insertError.message);
        }

        // Fallback to FCM on critical statuses for authenticated users
        let fcmAttempted = false;
        if (params.status && CRITICAL_STATUSES.has(params.status) && params.customerUserId) {
            fcmAttempted = true;
            const short = params.shortId || (params.orderId ? params.orderId.slice(-6).toUpperCase() : '');
            let pushBody = `Update on order #${short}`;
            if (params.status === 'ORDER_CONFIRMED') pushBody = `Order #${short} confirmed. Tap to view.`;
            else if (params.status === 'OUT_FOR_DELIVERY') pushBody = `Order #${short} is out for delivery!`;
            else if (params.status === 'COMPLETED') pushBody = `Order #${short} delivered! Tap to view receipt.`;

            await NotificationSender.sendPushToUser(params.customerUserId, {
                title: 'Jayeon OS',
                body: pushBody,
                link: params.orderId ? `/track/${params.orderId}` : '/account',
            }).catch(e => console.error('[TrackedWhatsApp] FCM fallback failed:', e));
        }

        return {
            success: false,
            failureLogged: !insertError,
            fcmFallbackAttempted: fcmAttempted,
            error: 'WHATSAPP_SEND_FAILED',
        };
    } catch (err: any) {
        console.error('[TrackedWhatsApp] Unexpected error:', err);
        return { success: false, error: err?.message || 'UNKNOWN_ERROR' };
    }
}
