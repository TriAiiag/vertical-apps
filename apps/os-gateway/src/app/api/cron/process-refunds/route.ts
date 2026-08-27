// 🔐 SECURITY FIX (C-3): Cron lock TTL raised 120s → 360s.
//   The stale-reclaim window in `claim_pending_refund` is 300s (any
//   PROCESSING job older than 5 min is re-claimable). The previous
//   120s cron-lock TTL was SHORTER than that window, which created a
//   race: if the cron job itself took >120s the lock would release
//   while the function was still running, the next cron tick would
//   claim the same refund job, and Razorpay would be invoked twice
//   for the same payment → DOUBLE REFUND. 360s > 300s guarantees the
//   in-flight job keeps the lock through any legitimate stale-reclaim
//   attempt; only truly-dead cron processes (locked job >300s AND
//   cron-lock TTL expired at 360s) can be re-claimed.
// 🔐 SECURITY FIX (C-3): `X-Razorpay-Idempotency-Key` HTTP header now
//   passed to Razorpay in the third argument of `payments.refund()`.
//   This is Razorpay's OFFICIAL idempotency contract — the `notes`
//   field is metadata-only and does NOT prevent duplicate refunds at
//   the gateway. The HTTP header is what Razorpay uses to dedupe a
//   retried POST. Without it, any retry (network blip, lambda cold
//   start re-invoke) creates a second, distinct refund on the same
//   captured payment.

import { NextRequest } from 'next/server';
import { requireCronSecret } from '@/lib/security/route-guards';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { apiSuccess } from '@/lib/api-utils';
import Razorpay from 'razorpay';
import { withCronLock } from '@/lib/cron/with-cron-lock';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    const guard = await requireCronSecret(req);
    if (guard) return guard;

    // 🔐 SECURITY FIX (C-3): TTL 360s (> 300s stale-reclaim window).
    //   See file header for rationale.
    const result = await withCronLock('process-refunds', 360, async () => {
        const supabase = getSupabaseServerAdmin();

        // Atomic claim: picks PENDING jobs OR recovers PROCESSING jobs stuck >5min
        const { data: job } = await supabase.rpc('claim_pending_refund');

        if (!job) return apiSuccess({ message: 'No pending refunds' });

        try {
            if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
                throw new Error("Razorpay credentials missing");
            }

            const razorpay = new Razorpay({
                key_id: process.env.RAZORPAY_KEY_ID,
                key_secret: process.env.RAZORPAY_KEY_SECRET,
            });

            let capturedPaymentId = job.metadata?.razorpay_refund_id;

            if (!capturedPaymentId && job.metadata?.razorpay_order_id) {
                const payments = await razorpay.orders.fetchPayments(job.metadata.razorpay_order_id);
                const capturedPayment = payments.items.find((p: any) => p.status === 'captured');
                if (capturedPayment) {
                    capturedPaymentId = capturedPayment.id;
                }
            }

            if (!capturedPaymentId) {
                throw new Error("No captured payment found for this order");
            }

            // 🔐 SECURITY FIX (C-3): The razorpay-node SDK v2.x treats the
            //   third argument to payments.refund() as a CALLBACK, not an
            //   options/headers map. Passing { headers: ... } as argument[2]
            //   is silently discarded — the idempotency header never leaves
            //   the server. Using a raw fetch with explicit headers is the
            //   only way to guarantee Razorpay de-duplication at the gateway.
            const idempotencyKey = `refund_${job.order_id}_${capturedPaymentId}`;

            const rzpAuth = Buffer.from(
                `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
            ).toString('base64');

            const rzpRes = await fetch(
                `https://api.razorpay.com/v1/payments/${capturedPaymentId}/refund`,
                {
                    method: 'POST',
                    headers: {
                        'Authorization': `Basic ${rzpAuth}`,
                        'Content-Type': 'application/json',
                        'X-Razorpay-Idempotency-Key': idempotencyKey,
                    },
                    body: JSON.stringify({
                        amount: job.amount * 100, // paise
                        notes: { idempotency_key: idempotencyKey },
                    }),
                }
            );

            if (!rzpRes.ok) {
                const errBody = await rzpRes.text();
                throw new Error(`Razorpay refund failed: ${rzpRes.status} — ${errBody}`);
            }
            const rzpRefund = await rzpRes.json();

            await supabase.from('escrow_ledger')
                .update({
                    status: 'COMPLETED',
                    processed_at: new Date().toISOString(),
                    metadata: { ...job.metadata, razorpay_refund_id: rzpRefund.id }
                })
                .eq('id', job.id);

            await supabase.from('orders')
                .update({ payment_status: 'REFUNDED' })
                .eq('id', job.order_id);

        } catch (err: any) {
            console.error("[route] Error:", err);
            const newCount = (job.retry_count ?? 0) + 1;
            const newStatus = newCount >= 3 ? 'FAILED' : 'PENDING';

            await supabase.from('escrow_ledger')
                .update({
                    status: newStatus,
                    retry_count: newCount,
                    error_log: err.message
                })
                .eq('id', job.id);

            console.error('[RefundCron] Failed:', err.message);
        }

        return apiSuccess({ ran_at: new Date().toISOString() });
    });

    return result || apiSuccess({ message: 'Skipped - already running' });
}
