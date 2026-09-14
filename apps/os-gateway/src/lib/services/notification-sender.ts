/**
 * JAYEON OS — Unified notification sender (M-5, issue #51).
 *
 * Channel contract (debate-approved, T5 tripwire):
 *   1. WhatsApp is the BEDROCK: `orderConfirmed` always attempts WhatsApp,
 *      regardless of whether any FCM token exists. FCM is a best-effort
 *      overlay on top, never a replacement and never a gate.
 *   2. FCM goes ONLY to authenticated recipients with a registered token
 *      (NEW-1: guests — no user_id — get NO push, ever; WhatsApp only).
 *   3. C3 / DPDP data-minimal lock-screen payloads: no customer names, no
 *      phone numbers, no addresses in notification titles or bodies. The
 *      lock screen shows a generic event; detail waits for the app.
 *
 * Token hygiene (Q1, absorbed): tokens the FCM API reports as unregistered
 * (messaging/registration-token-not-found, messaging/invalid-registration-
 * token, 404/410 semantics) are pruned from fcm_tokens on the spot.
 */

import { getSupabaseServerAdmin } from "@/lib/supabase";
import { sendWhatsAppMessage } from "@/lib/integrations/whatsapp";
import { getFcmAdmin, isFcmConfigured } from "@/lib/integrations/fcm-admin";

/** C3-clean push payload — generic title/body, detail rides in `data`. */
export interface PushPayload {
    title: string;
    body: string;
    /** Optional in-app deep link (e.g. `/account`), never PII. */
    link?: string;
}

/** Error codes from FCM that mean "delete this token row". */
const FCM_PRUNE_CODES = new Set([
    'messaging/registration-token-not-found',
    'messaging/invalid-registration-token',
    'messaging/registration-token-not-registered',
]);

class NotificationSenderImpl {
    /**
     * Sends an FCM notification to every device registered by one user.
     * Fail-soft: a missing token set, unconfigured FCM, or a failed send
     * logs and returns — it must never break the caller's flow (the
     * WhatsApp bedrock and the order itself both outrank push).
     */
    async sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
        try {
            if (!isFcmConfigured()) return; // bedrock unaffected (T5)

            const supabase = getSupabaseServerAdmin();
            const { data: tokenRows, error } = await supabase
                .from('fcm_tokens')
                .select('id, token')
                .eq('user_id', userId);

            if (error) {
                console.error('[FCM] token lookup failed:', error.message);
                return;
            }
            if (!tokenRows || tokenRows.length === 0) return;

            const firebaseApp = getFcmAdmin();
            if (!firebaseApp) return;
            const messaging = firebaseApp.messaging();

            const data: Record<string, string> = {};
            if (payload.link) data.link = payload.link;
            const message = {
                notification: { title: payload.title, body: payload.body },
                data,
            };

            // Per-token send (not multicast) so each token gets its own
            // success/error verdict — required for precise pruning.
            const staleIds: string[] = [];
            await Promise.all(
                tokenRows.map(async (row: { id: string; token: string }) => {
                    try {
                        await messaging.send({ ...message, token: row.token });
                    } catch (e: any) {
                        if (e?.code && FCM_PRUNE_CODES.has(e.code)) {
                            staleIds.push(row.id);
                        } else {
                            console.warn(`[FCM] send failed (kept): ${e?.code ?? e?.message}`);
                        }
                    }
                })
            );

            if (staleIds.length > 0) {
                await supabase.from('fcm_tokens').delete().in('id', staleIds);
                console.warn(`[FCM] pruned ${staleIds.length} unregistered token(s)`);
            }
        } catch (e) {
            console.error('[FCM] sendPushToUser error (non-fatal):', e);
        }
    }

    /**
     * Trigger 1 — order confirmed (order-persister.ts wiring point).
     *
     * WhatsApp: ALWAYS sent, identical text to the pre-M-5 behavior
     * (full order detail — WhatsApp is a private, authenticated channel,
     * so the C3 lock-screen minimality rule does not apply to it).
     * FCM: farmer recipients ("New order received") and the customer when
     * they are a registered user (guests have no user_id — NEW-1).
     */
    async orderConfirmed(params: {
        customerPhone: string;
        customerUserId: string | null;
        farmerUserIds: string[];
        shortId: string;
        itemsSummary: string;
        totalAmount: number;
        orderId: string;
        siteUrl: string;
        whatsappText: string;
    }): Promise<void> {
        // 1. Bedrock — always attempted, never gated on FCM state (T5).
        await sendWhatsAppMessage({
            to: params.customerPhone,
            text: params.whatsappText,
        }).catch(err => console.error('[WhatsApp] Order confirm failed:', err));

        // 2. FCM overlay — customer (registered users only; guests get
        //    WhatsApp above and nothing here, by NEW-1 design).
        if (params.customerUserId) {
            await this.sendPushToUser(params.customerUserId, {
                title: 'Jayeon OS',
                body: `Order #${params.shortId} confirmed. Tap to view details.`,
                link: `/track/${params.orderId}`,
            });
        }

        // 3. FCM overlay — each farmer whose products are in this order.
        for (const farmerUserId of params.farmerUserIds) {
            await this.sendPushToUser(farmerUserId, {
                title: 'Jayeon OS',
                body: 'New order received — open the app to see what to harvest.',
                link: '/account',
            });
        }
    }

    /**
     * Trigger 2 — escrow released to farmers (cron/release-escrow wiring
     * point). FCM-only: this event has no phone channel today (the debate
     * added no WhatsApp surface here — see PR "known limits").
     *
     * The sender owns farmer→user_id resolution so the route stays an
     * orchestration layer, and the WHOLE leg (including DB lookups) is
     * skipped when FCM is unconfigured — zero wasted queries per cron pass
     * while gate-0 is pending.
     */
    async escrowReleased(params: {
        farmerEntries: Array<{ farmer_id: string; amount: number }>;
    }): Promise<void> {
        try {
            if (!isFcmConfigured()) return;
            if (params.farmerEntries.length === 0) return;

            const supabase = getSupabaseServerAdmin();
            const farmerIds = params.farmerEntries.map(f => f.farmer_id);
            const { data: farmerUsers, error } = await supabase
                .from('farmers')
                .select('id, user_id')
                .in('id', farmerIds);

            if (error) {
                console.error('[FCM] farmer lookup failed:', error.message);
                return;
            }

            const amountByFarmer = new Map(
                params.farmerEntries.map(f => [f.farmer_id, f.amount])
            );

            for (const row of farmerUsers ?? []) {
                if (!row.user_id) continue; // no app account — no push surface
                const amountPaise = amountByFarmer.get(row.id) ?? 0;
                const rupees = Math.round(amountPaise / 100).toLocaleString('en-IN');
                await this.sendPushToUser(row.user_id as string, {
                    title: 'Jayeon OS',
                    body: `₹${rupees} released to your account.`,
                    link: '/account',
                });
            }
        } catch (e) {
            console.error('[FCM] escrowReleased error (non-fatal):', e);
        }
    }
}

export const NotificationSender = new NotificationSenderImpl();
