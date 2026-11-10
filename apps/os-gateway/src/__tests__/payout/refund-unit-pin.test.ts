/**
 * Escrow amount contract — refund unit pin (issue #32 decisions comment §D).
 *
 * Pins BOTH sides of the paise contract so neither can drift again:
 *   1. The escrow writers store PAISE (cancel route: order.total_amount;
 *      admin refund: refundAmount bounded by order.total_amount — both
 *      total_amount INTEGER paise per init_schema).
 *   2. process-refunds passes job.amount through UNMULTIPLIED to the
 *      Razorpay SDK. The pre-fix `job.amount * 100` was a rupee->paise
 *      double-conversion that attempted every refund at 100x the captured
 *      amount -> guaranteed Razorpay rejection -> silent FAILED-at-3 for
 *      every real refund since the queue's inception.
 *
 * Also pins the happy-path ledger writes (escrow COMPLETED + orders
 * REFUNDED) that a correct refund leaves behind.
 */

import { NextRequest } from "next/server";

jest.mock("@/lib/supabase");
jest.mock("@/lib/resilience/policies", () => ({
    fireWithPolicy: (_policy: any, fn: () => Promise<unknown>) => fn(),
    rpcWithPolicy: (_name: any, fn: () => Promise<unknown>) => fn(),
    razorpayPolicy: { fire: (fn: () => Promise<unknown>) => fn() },
}));
jest.mock("@/lib/cron/with-cron-lock", () => ({
    withCronLock: (_key: string, _ttl: number, fn: () => Promise<unknown>) =>
        fn().then((value) => ({ status: "completed", value })),
}));

const mockRefund = jest.fn();
const mockFetchMultipleRefund = jest.fn();
const mockFetchPayments = jest.fn();

jest.mock("razorpay", () => {
    return jest.fn().mockImplementation(() => ({
        payments: {
            refund: mockRefund,
            fetchMultipleRefund: mockFetchMultipleRefund,
        },
        orders: { fetchPayments: mockFetchPayments },
    }));
});

import { GET } from "../../app/api/cron/process-refunds/route";
import { getSupabaseServerAdmin } from "@/lib/supabase";

const ORDER_ID = "order-uuid-1";
const JOB_ID = "job-uuid-1";
const CAPTURED_PAYMENT_ID = "pay_CAP123";

// A real-world-shaped escrow refund job: amount in PAISE (₹1,000 = 100000),
// exactly as the cancel/admin writers store it.
const escrowRefundJob = {
    id: JOB_ID,
    order_id: ORDER_ID,
    type: "ESCROW_REFUND",
    amount: 100000,
    status: "PENDING",
    retry_count: 0,
    metadata: { razorpay_order_id: "order_RZP123" },
};

let mockSupabase: any;

describe("GET /api/cron/process-refunds — escrow amount contract (paise)", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.CRON_SECRET = "test-cron-secret";
        process.env.RAZORPAY_KEY_ID = "rzp_test_key";
        process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret";

        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            update: jest.fn().mockReturnThis(),
            insert: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValue({ data: { total_amount: 100000 }, error: null }),
            rpc: jest.fn().mockResolvedValue({ data: escrowRefundJob, error: null }),
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);

        // No prior refund with the idempotency note -> create path.
        mockFetchMultipleRefund.mockResolvedValue({ items: [] });
        // The captured payment lookup for the order.
        mockFetchPayments.mockResolvedValue({
            items: [{ id: CAPTURED_PAYMENT_ID, status: "captured" }],
        });
        mockRefund.mockResolvedValue({ id: "rfnd_NEW1" });
    });

    it("passes job.amount UNMULTIPLIED to Razorpay — the x100 double-conversion is gone", async () => {
        const req = new NextRequest("http://localhost:3000/api/cron/process-refunds", {
            headers: { authorization: "Bearer test-cron-secret" },
        });
        const res = await GET(req);
        expect(res.status).toBe(200);

        // THE PIN: refund amount is exactly the escrow_ledger.amount in paise.
        expect(mockRefund).toHaveBeenCalledWith(CAPTURED_PAYMENT_ID, {
            amount: 100000,
            notes: { idempotency_key: `refund_${ORDER_ID}_${CAPTURED_PAYMENT_ID}` },
        });
    });

    it("would have sent 100x (the pre-fix behavior) — regression falsifier pin", async () => {
        // Sanity guard for the pin itself: proves the mock setup WOULD catch
        // the old bug (the assertion below fails against the pre-fix code,
        // which sent 10000000).
        const req = new NextRequest("http://localhost:3000/api/cron/process-refunds", {
            headers: { authorization: "Bearer test-cron-secret" },
        });
        await GET(req);
        const sentAmount = mockRefund.mock.calls[0][1].amount;
        expect(sentAmount).not.toBe(escrowRefundJob.amount * 100);
        expect(sentAmount).toBe(escrowRefundJob.amount);
    });

    it("marks the escrow job COMPLETED and the order REFUNDED after a successful FULL refund", async () => {
        const req = new NextRequest("http://localhost:3000/api/cron/process-refunds", {
            headers: { authorization: "Bearer test-cron-secret" },
        });
        const res = await GET(req);
        expect(res.status).toBe(200);

        expect(mockSupabase.from).toHaveBeenCalledWith("escrow_ledger");
        expect(mockSupabase.update).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "COMPLETED",
                metadata: expect.objectContaining({ razorpay_refund_id: "rfnd_NEW1" }),
            })
        );
        expect(mockSupabase.from).toHaveBeenCalledWith("orders");
        expect(mockSupabase.update).toHaveBeenCalledWith({ payment_status: "REFUNDED" });
    });

    it("replays (no new refund) when an idempotent refund already exists", async () => {
        mockFetchMultipleRefund.mockResolvedValue({
            items: [
                {
                    id: "rfnd_OLD1",
                    notes: { idempotency_key: `refund_${ORDER_ID}_${CAPTURED_PAYMENT_ID}` },
                },
            ],
        });
        const req = new NextRequest("http://localhost:3000/api/cron/process-refunds", {
            headers: { authorization: "Bearer test-cron-secret" },
        });
        const res = await GET(req);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.replayed).toBe(true);
        expect(mockRefund).not.toHaveBeenCalled();
        expect(mockSupabase.update).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "COMPLETED",
                metadata: expect.objectContaining({ razorpay_refund_id: "rfnd_OLD1" }),
            })
        );
    });

    it("fails loud (500) when the claim RPC drops — Round-10 F1 lesson", async () => {
        mockSupabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "rpc dropped" } });
        const req = new NextRequest("http://localhost:3000/api/cron/process-refunds", {
            headers: { authorization: "Bearer test-cron-secret" },
        });
        const res = await GET(req);
        expect(res.status).toBe(500);
        const body = await res.json();
        expect(body.error).toContain("claim failed");
    });

    // ── WO-D Gap D/E (r228, issue #103) ────────────────────────────────────
    it("marks a PARTIAL refund PARTIALLY_REFUNDED — never lies REFUNDED for partial money", async () => {
        // ₹400 refund on a ₹1,000 order (both paise): the pre-fix code stamped
        // REFUNDED here — a money-state lie (full refund recorded, remainder
        // nowhere). The pin: partial amount < order total ⇒ PARTIALLY_REFUNDED.
        mockSupabase.rpc.mockResolvedValueOnce({
            data: { ...escrowRefundJob, amount: 40000 },
            error: null,
        });
        const req = new NextRequest("http://localhost:3000/api/cron/process-refunds", {
            headers: { authorization: "Bearer test-cron-secret" },
        });
        const res = await GET(req);
        expect(res.status).toBe(200);
        expect(mockSupabase.update).toHaveBeenCalledWith({ payment_status: "PARTIALLY_REFUNDED" });
        // And the refund STILL executes at the exact partial paise amount.
        expect(mockRefund).toHaveBeenCalledWith(CAPTURED_PAYMENT_ID, {
            amount: 40000,
            notes: { idempotency_key: `refund_${ORDER_ID}_${CAPTURED_PAYMENT_ID}` },
        });
    });

    it("derives FULL vs PARTIAL on the idempotent replay path too", async () => {
        mockSupabase.rpc.mockResolvedValueOnce({
            data: { ...escrowRefundJob, amount: 40000 },
            error: null,
        });
        mockFetchMultipleRefund.mockResolvedValue({
            items: [
                {
                    id: "rfnd_OLD2",
                    notes: { idempotency_key: `refund_${ORDER_ID}_${CAPTURED_PAYMENT_ID}` },
                },
            ],
        });
        const req = new NextRequest("http://localhost:3000/api/cron/process-refunds", {
            headers: { authorization: "Bearer test-cron-secret" },
        });
        const res = await GET(req);
        expect(res.status).toBe(200);
        expect(mockSupabase.update).toHaveBeenCalledWith({ payment_status: "PARTIALLY_REFUNDED" });
        expect(mockRefund).not.toHaveBeenCalled();
    });
});
