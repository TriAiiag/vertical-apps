import { NextRequest } from "next/server";
import { POST } from "../app/api/orders/webhook/route";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import crypto from "crypto";

jest.mock("@/lib/supabase");

describe("Razorpay Webhook Route Unit Tests", () => {
    const WEBHOOK_SECRET = "test_webhook_secret";
    const EVENT_ID = "evt_123456";
    const ORDER_ID = "order_999";
    const PAYMENT_ID = "pay_888";

    let mockSupabase: any;

    const generateSignature = (bodyText: string) => {
        return crypto
            .createHmac("sha256", WEBHOOK_SECRET)
            .update(bodyText)
            .digest("hex");
    };

    beforeEach(() => {
        process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
        jest.clearAllMocks();

        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            update: jest.fn().mockReturnThis(),
            insert: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            in: jest.fn().mockReturnThis(),
            single: jest.fn(),
            maybeSingle: jest.fn(),
            rpc: jest.fn().mockResolvedValue({ error: null }),
            then: jest.fn().mockImplementation((resolve) => {
                resolve({ count: 0, data: [], error: null });
            })
        };

        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);
    });

    it("should return 401 if x-razorpay-signature header is missing", async () => {
        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: JSON.stringify({ id: EVENT_ID }),
        });

        const res = await POST(req);
        expect(res.status).toBe(401);
        const data = await res.json();
        expect(data.error).toBe("Unauthorized");
    });

    it("should return 403 if signature verification fails", async () => {
        const bodyText = JSON.stringify({ id: EVENT_ID });
        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: bodyText,
            headers: {
                "x-razorpay-signature": "bad_signature",
            },
        });

        const res = await POST(req);
        expect(res.status).toBe(403);
        const data = await res.json();
        expect(data.error).toBe("Invalid signature");
    });

    it("should return 400 if event ID is missing from payload", async () => {
        const payloadText = JSON.stringify({ event: "payment.captured", payload: {} });
        const signature = generateSignature(payloadText);

        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: payloadText,
            headers: {
                "x-razorpay-signature": signature,
            },
        });

        const res = await POST(req);
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.error).toContain("Missing event ID");
    });

    it("should skip processing and return 200 with duplicated: true if event was already processed", async () => {
        const payloadText = JSON.stringify({
            id: EVENT_ID,
            event: "payment.captured",
            payload: {
                payment: {
                    entity: {
                        id: PAYMENT_ID,
                        order_id: ORDER_ID,
                    }
                }
            }
        });
        const signature = generateSignature(payloadText);

        // Mock checking webhook_events table: already exists
        mockSupabase.maybeSingle.mockResolvedValue({
            data: { event_id: EVENT_ID },
            error: null,
        });

        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: payloadText,
            headers: {
                "x-razorpay-signature": signature,
            },
        });

        const res = await POST(req);
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.duplicated).toBe(true);
        expect(mockSupabase.insert).not.toHaveBeenCalled();
    });

    it("should handle payment.captured successfully for PENDING order, wire escrow/tip, and decrement stock", async () => {
        const payloadText = JSON.stringify({
            id: EVENT_ID,
            event: "payment.captured",
            payload: {
                payment: {
                    entity: {
                        id: PAYMENT_ID,
                        order_id: ORDER_ID,
                    }
                }
            }
        });
        const signature = generateSignature(payloadText);

        // 1. Webhook_events check: not exists
        mockSupabase.maybeSingle.mockResolvedValue({
            data: null,
            error: null,
        });

        // 2. Webhook_events insert: success
        mockSupabase.insert.mockResolvedValue({
            error: null,
        });

        // 3. Orders fetch: PENDING status
        mockSupabase.single
            .mockImplementationOnce(() => Promise.resolve({
                data: { payment_status: "PENDING", razorpay_payment_id: null },
                error: null,
            }))
            // 4. Order details fetch for ledger allocation
            .mockImplementationOnce(() => Promise.resolve({
                data: {
                    id: "order_uuid",
                    farmer_tip: 150,
                    order_items: [
                        {
                            quantity: 2,
                            price_locked: 100,
                            product_id: "prod_1",
                            products: { farmer_id: "farmer_1" }
                        }
                    ]
                },
                error: null,
            }))
            // 5. Deduct stock order items fetch
            .mockImplementationOnce(() => Promise.resolve({
                data: {
                    order_items: [
                        { product_id: "prod_1", quantity: 2 }
                    ]
                },
                error: null,
            }));



        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: payloadText,
            headers: {
                "x-razorpay-signature": signature,
            },
        });

        const res = await POST(req);
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.success).toBe(true);

        // Verify webhook events tracked
        expect(mockSupabase.from).toHaveBeenCalledWith("webhook_events");

        // Verify order status updated to PAID
        expect(mockSupabase.update).toHaveBeenCalledWith({
            payment_status: "PAID",
            razorpay_payment_id: PAYMENT_ID,
        });

        // F-1 fix (issue #32 comment 5641607859): the hold is recorded in
        // escrow_ledger — the OLD wallet_ledgers target had no such columns
        // (farmer_id/order_id/amount/transaction_type/scheduled_release_at)
        // and the insert silently never executed. ONE row per order, tip
        // unallocated in metadata (Q-1).
        expect(mockSupabase.from).toHaveBeenCalledWith("escrow_ledger");
        expect(mockSupabase.insert).toHaveBeenCalledWith(expect.objectContaining({
            order_id: "order_uuid",
            type: "ESCROW_HOLD",
            amount: 200,
            status: "PENDING",
            metadata: expect.objectContaining({
                farmer_breakdown: [{ farmer_id: "farmer_1", amount: 200 }],
                farmer_tip: 150,
                scheduled_release_at: expect.any(String),
            }),
        }));
        // Q-1: no invented tip allocation — the phantom FARMER_TIP_CREDIT
        // row (tip-to-first-farmer) is retired.
        expect(mockSupabase.insert).not.toHaveBeenCalledWith(
            expect.objectContaining({ transaction_type: "FARMER_TIP_CREDIT" })
        );

        // Verify RPC stock decrement was NOT called (Feature #3/#10 removed it;
        // stock is reserved at checkout, not on payment capture).
        expect(mockSupabase.rpc).not.toHaveBeenCalledWith("decrement_stock", expect.anything());
    });

    it("should release inventory and cancel order for payment.failed event", async () => {
        const payloadText = JSON.stringify({
            id: EVENT_ID,
            event: "payment.failed",
            payload: {
                payment: {
                    entity: {
                        id: PAYMENT_ID,
                        order_id: ORDER_ID,
                    }
                }
            }
        });
        const signature = generateSignature(payloadText);

        // 1. Webhook_events check: not exists
        mockSupabase.maybeSingle.mockResolvedValue({
            data: null,
            error: null,
        });

        // 2. Webhook_events insert: success
        mockSupabase.insert.mockResolvedValue({
            error: null,
        });

        // 3. Orders fetch for failed event
        mockSupabase.single.mockResolvedValue({
            data: {
                id: "order_uuid",
                order_items: [
                    { product_id: "prod_1", quantity: 2 }
                ]
            },
            error: null,
        });

        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: payloadText,
            headers: {
                "x-razorpay-signature": signature,
            },
        });

        const res = await POST(req);
        expect(res.status).toBe(200);

        // Verify release inventory RPC called
        expect(mockSupabase.rpc).toHaveBeenCalledWith("release_inventory", {
            p_product_id: "prod_1",
            p_quantity: 2,
        });

        // Verify order status cancelled and payment_status FAILED
        expect(mockSupabase.update).toHaveBeenCalledWith({
            payment_status: "FAILED",
            status: "CANCELLED",
        });
    });
});
