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
import { checkoutOrderLink } from "@/lib/security/checkout-order-link";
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

/**
 * #61 hotfix (finding 4) — FCM send timeout. firebase-admin's
 * messaging.send() accepts no AbortSignal, so a stalled FCM connection
 * would otherwise hang the caller indefinitely. The callers include the
 * CHECKOUT path (order-persister.ts awaits orderConfirmed inline), so
 * this race is money-route load-bearing. 15s matches the WhatsApp
 * discipline (whatsapp.ts AbortSignal.timeout). Helper shape follows
 * the model-router.ts withTimeout house pattern; the timer is cleared
 * on BOTH settle paths so no handle leaks.
 */
const FCM_SEND_TIMEOUT_MS = 15_000;

function withFcmSendTimeout<T>(promise: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(
            () => reject(new Error(`[FCM] send timed out after ${FCM_SEND_TIMEOUT_MS}ms`)),
            FCM_SEND_TIMEOUT_MS
        );
        promise.then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (err) => {
                clearTimeout(timer);
                reject(err);
            }
        );
    });
}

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
                        // #61: timeout-wrapped — a hung FCM connection must
                        // never hang the caller (checkout awaits this path
                        // inline via orderConfirmed). Timeout is NOT a
                        // prune verdict — the token is kept.
                        await withFcmSendTimeout(
                            messaging.send({ ...message, token: row.token })
                        );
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
        privateLinks?: boolean;
    }): Promise<void> {
        let text = params.whatsappText;
        if (params.privateLinks && !params.customerUserId) {
            try {
                const { data, error } = await getSupabaseServerAdmin().from('orders')
                    .select('created_at')
                    .eq('id', params.orderId)
                    .eq('customer_phone', params.customerPhone)
                    .eq('payment_method', 'COD')
                    .maybeSingle();
                const link = !error && data
                    ? checkoutOrderLink('track:', '/api/public/order-tracking', params.orderId, data.created_at)
                    : null;
                if (link) text = text.replace(
                    `ఆర్డర్ ట్రాకింగ్ (Track): ${params.siteUrl}/track/${params.orderId}`,
                    `ఆర్డర్ ట్రాకింగ్ (Track): ${link}`,
                );
            } catch {
                console.warn('[NotificationSender] Private tracking link unavailable');
            }
        }

        // 1. Bedrock — always attempted, never gated on FCM state (T5).
        await sendWhatsAppMessage({
            to: params.customerPhone,
            text,
            sensitive: params.privateLinks,
        }).catch(() => console.error('[WhatsApp] Order confirmation failed'));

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
     *
     * #56 (issue audit, 2026-09-14): the body is STATUS-AWARE. The
     * release_escrow_for_order RPC returns farmers as
     * [{farmer_id, amount, status}] (20260912000000:307-311) and the route
     * now passes status through. A HELD_FOR_REVIEW payout must never be
     * announced as "released to your account" — the farmer would check
     * their bank, find nothing, and lose trust in every future message:
     *   * HELD_*              → neutral, no amount, no "released"
     *   * PENDING/PROCESSING/PROCESSED → escrow-phrased with the amount
     *     (matches the A1 digest's wording discipline: money left escrow;
     *     the payout drain decides arrival time)
     *   * status absent (null) → legacy text (backward-compatible shape
     *     for status-less callers; the RPC always sends status today)
     */
    async escrowReleased(params: {
        farmerEntries: Array<{ farmer_id: string; amount: number; status?: string | null }>;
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

            const entryByFarmer = new Map(
                params.farmerEntries.map(f => [f.farmer_id, f])
            );

            for (const row of farmerUsers ?? []) {
                if (!row.user_id) continue; // no app account — no push surface
                const entry = entryByFarmer.get(row.id);
                const amountPaise = entry?.amount ?? 0;
                const status = entry?.status ?? null;
                const rupees = Math.round(amountPaise / 100).toLocaleString('en-IN');

                let body: string;
                if (status && status.startsWith('HELD')) {
                    // #56: held payouts — neutral wording, zero amount on
                    // the lock screen (C3/DPDP minimality for bad news).
                    body = 'Escrow update available — see your account.';
                } else if (status) {
                    // #56: escrow-phrased truth — released FROM escrow; the
                    // digest's wording discipline extended to push.
                    body = `₹${rupees} released from escrow.`;
                } else {
                    body = `₹${rupees} released to your account.`; // legacy (#56 compat)
                }

                await this.sendPushToUser(row.user_id as string, {
                    title: 'Jayeon OS',
                    body,
                    link: '/account',
                });
            }
        } catch (e) {
            console.error('[FCM] escrowReleased error (non-fatal):', e);
        }
    }

    /**
     * A1 (issue #55, approved Design A′) — daily WhatsApp escrow-release
     * digest: one template message per farmer per day carrying ONLY that
     * farmer's own aggregates (total + order count).
     *
     * TEMPLATE PATH ONLY (R-1): the digest is a business-initiated message
     * outside Meta's 24h customer-service window — free-form text does not
     * deliver there. It MUST ride the pre-approved `escrow_release_digest`
     * template (utility category; owner-side approval is on the #53
     * checklist — same sitting that sets the two WhatsApp env vars).
     *
     * DPDP minimality (C-5): template parameters carry ONLY the rupee
     * total and the order count — no names, no phone numbers in the
     * payload body. The template's FIRST line is defined neutral on the
     * Meta side (no amount on WhatsApp previews) — that first-line shape
     * is part of the #53 template-approval item.
     *
     * Returns true when Meta accepts the send, false otherwise — the
     * route's claim-first retry semantics (attempts, takeover) live in
     * payout_digest_log, not here.
     */
    async sendEscrowReleaseDigest(params: {
        farmerPhone: string;
        totalNetPaise: number;
        orderCount: number;
    }): Promise<boolean> {
        // Telugu-first user base (M-3); sendSundayBlast's language-code
        // house pattern. The template body itself is bilingual (owner-side
        // definition in the Meta console).
        const rupees = Math.round(params.totalNetPaise / 100).toLocaleString('en-IN');
        return sendWhatsAppMessage({
            to: params.farmerPhone,
            template: {
                name: 'escrow_release_digest',
                language: { code: 'te' },
                components: [{
                    type: 'body',
                    parameters: [
                        { type: 'text', text: rupees },
                        { type: 'text', text: String(params.orderCount) },
                    ],
                }],
            },
        });
    }
}

export const NotificationSender = new NotificationSenderImpl();
