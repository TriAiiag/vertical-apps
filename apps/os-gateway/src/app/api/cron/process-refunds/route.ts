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

    const result = await withCronLock('process-refunds', 120, async () => {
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

            const rzpRefund = await razorpay.payments.refund(capturedPaymentId, {
                amount: job.amount * 100, // paise
                notes: { idempotency_key: `refund_${job.order_id}_${capturedPaymentId}` }
            });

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
