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

// WO-F14 review round 6 (GPT finding 2): the route now fetches the payment
// server-to-server before capturing — mock the Razorpay SDK surface.
const mockPaymentsFetch = jest.fn();
jest.mock('razorpay', () => ({
    __esModule: true,
    default: jest.fn().mockImplementation(() => ({
        payments: { fetch: mockPaymentsFetch },
    })),
}));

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
        process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
        jest.clearAllMocks();

        // Default S2S payment entity: fully captured, INR, belonging to this
        // order, amount matching the order total the fixtures imply (10000p).
        mockPaymentsFetch.mockResolvedValue({
            id: PAYMENT_ID,
            amount: 10000,
            currency: 'INR',
            order_id: ORDER_ID,
            status: 'captured',
        });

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
                // Review round 6 (NF-4 closed): the gateway-authoritative
                // captured amount — never null on this rail anymore.
                p_captured_amount: 10000,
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
                // Replay still carries the verified amount — the RPC's
                // underpayment guard runs on every rail (review round 6).
                p_captured_amount: 10000,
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

    // ── Review round 6 (GPT finding 2 — NF-4): S2S amount verification ────

    it('should pass the GATEWAY-verified amount to the RPC and surface underpayment as a refusal', async () => {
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

        // The gateway truth: only 9000p captured on a 10000p order. The RPC's
        // underpayment guard (T21d) refuses; the route must relay the refusal.
        mockPaymentsFetch.mockResolvedValueOnce({
            id: PAYMENT_ID,
            amount: 9000,
            currency: 'INR',
            order_id: ORDER_ID,
            status: 'captured',
        });
        mockSupabase.rpc.mockResolvedValueOnce({
            data: { success: false, reason: 'underpayment', captured_amount: 9000, order_total: 10000 },
            error: null,
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(409);
        expect(data.success).toBe(false);
        // The RPC must receive the gateway-authoritative amount, not null.
        expect(mockSupabase.rpc).toHaveBeenCalledWith(
            'capture_razorpay_payment',
            {
                p_order_id: 'order_uuid',
                p_razorpay_payment_id: PAYMENT_ID,
                p_captured_amount: 9000,
            }
        );
    });

    it('should refuse a payment that belongs to a DIFFERENT gateway order (cross-order replay)', async () => {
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

        mockPaymentsFetch.mockResolvedValueOnce({
            id: PAYMENT_ID,
            amount: 10000,
            currency: 'INR',
            order_id: 'order_SOMEONE_ELSE',
            status: 'captured',
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(400);
        expect(data.success).toBe(false);
        expect(data.error).toContain('does not belong');
        expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('should refuse an unexpected currency', async () => {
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

        mockPaymentsFetch.mockResolvedValueOnce({
            id: PAYMENT_ID,
            amount: 10000,
            currency: 'USD',
            order_id: ORDER_ID,
            status: 'captured',
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(400);
        expect(data.error).toContain('currency');
        expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('should refuse a payment that is not yet captured (fail closed, webhook reconciles)', async () => {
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

        mockPaymentsFetch.mockResolvedValueOnce({
            id: PAYMENT_ID,
            amount: 10000,
            currency: 'INR',
            order_id: ORDER_ID,
            status: 'authorized',
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(409);
        expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('should fail CLOSED (502) when the Razorpay S2S fetch itself fails', async () => {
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

        mockPaymentsFetch.mockRejectedValueOnce(new Error('simulated gateway outage'));

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(502);
        expect(data.success).toBe(false);
        // No capture without the gateway truth — the order stays PENDING and
        // the signed webhook redelivery remains the reconciliation lane.
        expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('should fail CLOSED (503) when the server-side Razorpay keys are not configured', async () => {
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

        delete process.env.RAZORPAY_KEY_ID;

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(503);
        expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });
});
