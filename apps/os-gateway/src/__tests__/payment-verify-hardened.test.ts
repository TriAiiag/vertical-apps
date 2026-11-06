import { NextRequest } from 'next/server';
import { POST } from '../app/api/orders/payment-verify/route';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { parseAndValidateJson } from '@/lib/security/validation';
import { headers } from 'next/headers';
import crypto from 'node:crypto';

jest.mock('@/lib/supabase');
jest.mock('@/lib/security/validation', () => {
    const actual = jest.requireActual('@/lib/security/validation');
    return {
        ...actual,
        parseAndValidateJson: jest.fn(),
    };
});
jest.mock('next/headers');

describe('Payment Verification Hardened Tests', () => {
    const SECRET = 'test_secret';
    const ORDER_ID = 'order_123';
    const PAYMENT_ID = 'pay_456';
    const VALID_SIGNATURE = crypto.createHmac('sha256', SECRET)
        .update(`${ORDER_ID}|${PAYMENT_ID}`)
        .digest('hex');

    let mockSupabase: any;

    beforeEach(() => {
        process.env.RAZORPAY_KEY_SECRET = SECRET;
        jest.clearAllMocks();

        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            update: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: jest.fn(),
            // WO-F14 F-6 (chair review round 3): the payment flip AND the
            // coupon commit are ONE atomic RPC call now.
            rpc: jest.fn().mockResolvedValue({
                data: { success: true, outcome: 'captured', coupon: 'no_coupon' },
                error: null,
            }),
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);

        (headers as jest.Mock).mockResolvedValue({
            get: jest.fn().mockReturnValue('http://localhost:3000'),
        });
    });

    it('should atomically capture payment + coupon for a PENDING order', async () => {
        (parseAndValidateJson as jest.Mock).mockResolvedValue({
            data: {
                razorpay_order_id: ORDER_ID,
                razorpay_payment_id: PAYMENT_ID,
                razorpay_signature: VALID_SIGNATURE,
            },
        });

        mockSupabase.single.mockResolvedValue({
            data: { id: 'order_uuid', payment_status: 'PENDING' },
            error: null,
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(200);
        expect(data.success).toBe(true);
        // The guarded PAID flip and the coupon commit must go through the ONE
        // atomic RPC — never a bare table UPDATE followed by a best-effort
        // coupon call (the fail-open split WO-F14 F-6 removed).
        expect(mockSupabase.update).not.toHaveBeenCalled();
        expect(mockSupabase.rpc).toHaveBeenCalledWith(
            'capture_razorpay_payment',
            {
                p_order_id: 'order_uuid',
                p_razorpay_payment_id: PAYMENT_ID,
                p_captured_amount: null,
            }
        );
    });

    it('should fail CLOSED when the atomic capture RPC errors', async () => {
        (parseAndValidateJson as jest.Mock).mockResolvedValue({
            data: {
                razorpay_order_id: ORDER_ID,
                razorpay_payment_id: PAYMENT_ID,
                razorpay_signature: VALID_SIGNATURE,
            },
        });

        mockSupabase.single.mockResolvedValue({
            data: { id: 'order_uuid', payment_status: 'PENDING' },
            error: null,
        });

        // Fail-closed by design (WO-F14 F-6): the single transaction rolled
        // back, the order is untouched, and NO paid-order-without-coupon
        // state can exist. The webhook redelivery reconciles.
        mockSupabase.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: 'simulated breaker-open' },
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(500);
        expect(data.success).toBe(false);
    });

    it('should reconcile the coupon leg for an already-PAID order (no skip)', async () => {
        (parseAndValidateJson as jest.Mock).mockResolvedValue({
            data: {
                razorpay_order_id: ORDER_ID,
                razorpay_payment_id: PAYMENT_ID,
                razorpay_signature: VALID_SIGNATURE,
            },
        });

        mockSupabase.single.mockResolvedValue({
            data: { id: 'order_uuid', payment_status: 'PAID' },
            error: null,
        });

        // The duplicate path must RETRY the coupon commit through the same
        // RPC (outcome already_paid), not return success without it.
        mockSupabase.rpc.mockResolvedValueOnce({
            data: { success: true, outcome: 'already_paid', coupon: 'already_committed' },
            error: null,
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(200);
        expect(data.already_verified).toBe(true);
        expect(mockSupabase.update).not.toHaveBeenCalled();
        expect(mockSupabase.rpc).toHaveBeenCalledWith(
            'capture_razorpay_payment',
            {
                p_order_id: 'order_uuid',
                p_razorpay_payment_id: PAYMENT_ID,
                p_captured_amount: null,
            }
        );
    });

    // r89 pin — never resurrect a cancelled/expired order (the capture RPC
    // re-checks under the row lock; this fast-fail keeps the 409)
    it('should return 409 and NOT capture a CANCELLED order even with a valid signature', async () => {
        (parseAndValidateJson as jest.Mock).mockResolvedValue({
            data: {
                razorpay_order_id: ORDER_ID,
                razorpay_payment_id: PAYMENT_ID,
                razorpay_signature: VALID_SIGNATURE,
            },
        });

        mockSupabase.single.mockResolvedValue({
            data: { id: 'order_uuid', status: 'CANCELLED', payment_status: 'PENDING' },
            error: null,
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(409);
        expect(data.success).toBe(false);
        expect(mockSupabase.update).not.toHaveBeenCalled();
        expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('should return 409 when the RPC refuses the capture (state changed concurrently)', async () => {
        (parseAndValidateJson as jest.Mock).mockResolvedValue({
            data: {
                razorpay_order_id: ORDER_ID,
                razorpay_payment_id: PAYMENT_ID,
                razorpay_signature: VALID_SIGNATURE,
            },
        });

        mockSupabase.single.mockResolvedValue({
            data: { id: 'order_uuid', payment_status: 'PENDING' },
            error: null,
        });

        // The guarded transition lost the race inside the RPC (the optimistic
        // lock now lives in capture_razorpay_payment).
        mockSupabase.rpc.mockResolvedValueOnce({
            data: { success: false, reason: 'invalid_payment_state', payment_status: 'FAILED' },
            error: null,
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(409);
        expect(data.success).toBe(false);
        expect(data.error).toContain('Order may have expired');
    });

    it('should return 400 for invalid signature', async () => {
        (parseAndValidateJson as jest.Mock).mockResolvedValue({
            data: {
                razorpay_order_id: ORDER_ID,
                razorpay_payment_id: PAYMENT_ID,
                razorpay_signature: 'invalid_sig',
            },
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(400);
        expect(data.error).toContain('signature invalid');
    });
});
