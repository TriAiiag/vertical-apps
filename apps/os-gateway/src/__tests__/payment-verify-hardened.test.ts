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
            // #89 R2: the verify path now commits the coupon saga through
            // the shared commit_coupon_for_order RPC.
            rpc: jest.fn().mockResolvedValue({
                data: { success: true, outcome: 'no_coupon' },
                error: null,
            }),
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);

        (headers as jest.Mock).mockResolvedValue({
            get: jest.fn().mockReturnValue('http://localhost:3000'),
        });
    });

    it('should successfully verify payment for a PENDING order', async () => {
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

        // For the update()...select() call
        // We need to handle that mockSupabase.select() is called again
        mockSupabase.select.mockImplementation((query: string) => {
            if (query === 'id') {
                return Promise.resolve({
                    data: [{ id: 'order_uuid' }],
                    error: null,
                });
            }
            return mockSupabase; // For the first select() in fetch
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(200);
        expect(data.success).toBe(true);
        expect(mockSupabase.update).toHaveBeenCalled();
        // R2 (#89): the winning transition must commit the coupon saga via
        // the shared RPC (previously dead code — the select omitted the
        // reservation id entirely).
        expect(mockSupabase.rpc).toHaveBeenCalledWith(
            'commit_coupon_for_order',
            { p_order_id: 'order_uuid' }
        );
    });

    it('should log but not fail the verify when the coupon commit RPC errors', async () => {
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

        mockSupabase.select.mockImplementation((query: string) => {
            if (query === 'id') {
                return Promise.resolve({
                    data: [{ id: 'order_uuid' }],
                    error: null,
                });
            }
            return mockSupabase;
        });

        // Non-fatal by design: reservation stays 'reserved' → expires →
        // capacity freed. The verify itself must still succeed.
        mockSupabase.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: 'simulated breaker-open' },
        });

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(200);
        expect(data.success).toBe(true);
    });

    it('should return success and already_verified: true if order is already PAID', async () => {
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

        const req = new NextRequest('http://localhost:3000/api/orders/payment-verify', {
            method: 'POST',
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(200);
        expect(data.already_verified).toBe(true);
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    // r89 pin — never resurrect a cancelled/expired order (the optimistic lock
    // only guards payment_status; a CANCELLED order with payment_status PENDING
    // would otherwise flip back to PENDING_HARVEST on a late verify)
    it('should return 409 and NOT update a CANCELLED order even with a valid signature', async () => {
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
    });

    it('should return 409 if order is NOT in PENDING state (optimistic lock fail)', async () => {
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

        // Mock update returning empty array (no rows affected)
        mockSupabase.select.mockImplementation((query: string) => {
            if (query === 'id') {
                return Promise.resolve({
                    data: [], 
                    error: null,
                });
            }
            return mockSupabase;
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
