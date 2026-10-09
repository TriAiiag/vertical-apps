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

        // B-6 (skeptic review 5978400774): the PAID transition is now a
        // guarded UPDATE (.eq payment_status PENDING) + .select(id) whose
        // result gates fulfillment. In this test insert() is mocked to
        // resolve directly (bypassing the thenable), so the FIRST direct
        // chainable await is the guarded transition itself — it must
        // resolve one transitioned row so fulfillment proceeds. The count
        // query later in the flow falls back to the default empty result.
        mockSupabase.then.mockImplementationOnce((resolve: any) =>
            resolve({ data: [{ id: "order_uuid" }], error: null }));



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

    it("B-6: skips fulfillment when the PENDING-transition UPDATE matches zero rows (concurrent webhook won the race)", async () => {
        const payloadText = JSON.stringify({
            id: EVENT_ID,
            event: "payment.captured",
            payload: {
                payment: {
                    entity: {
                        id: PAYMENT_ID,
                        order_id: ORDER_ID,
                        amount: 10000,
                    }
                }
            }
        });
        const signature = generateSignature(payloadText);

        // 1. Webhook_events check: not exists
        mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
        // 2. Webhook_events insert: success
        mockSupabase.insert.mockResolvedValue({ error: null });
        // 3. Orders fetch: still PENDING on read (race window)
        mockSupabase.single.mockImplementationOnce(() => Promise.resolve({
            data: {
                payment_status: "PENDING",
                razorpay_payment_id: null,
                total_amount: 10000,
            },
            error: null,
        }));
        // Mock for ensureEscrowHold (called during the concurrent transition
        // exit). NON-EMPTY order_items: the audit-repair must actually reach
        // the insert (RC-1 / round-2 review 6072902969) — with empty items the
        // helper returns before inserting and the payload assertion below
        // would silently pass on a deleted insert call.
        mockSupabase.single.mockResolvedValueOnce({
            data: {
                id: "order-uuid",
                farmer_tip: 0,
                order_items: [
                    {
                        quantity: 2,
                        price_locked: 150,
                        product_id: "prod_1",
                        products: { farmer_id: "farmer_1" },
                    },
                ],
            },
            error: null,
        });
        mockSupabase.in.mockResolvedValueOnce({ count: 0, error: null });

        // 4. The guarded transition resolves ZERO rows: a concurrent
        // webhook already moved the order out of PENDING between our read
        // and our UPDATE. Fulfillment (escrow hold, ledgers) must be
        // skipped entirely and the event acknowledged (idempotent).
        // insert() resolves directly in this test, so the transition is the
        // first thenable await — the mock default already resolves
        // { data: [], error: null }, which is exactly the race outcome.
        // (No explicit override needed.)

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

        // The guarded UPDATE was attempted (with the state-machine predicate)...
        expect(mockSupabase.update).toHaveBeenCalledWith({
            payment_status: "PAID",
            razorpay_payment_id: PAYMENT_ID,
        });
        // ...and although fulfillment was skipped, the RC-1 audit-repair path
        // must have written the ESCROW_HOLD row: this assertion inspects the
        // INSERT payload (amount = Σ qty×price_locked, per-farmer breakdown),
        // so deleting the ensureEscrowHold call on the loser path FAILS here.
        expect(mockSupabase.from).toHaveBeenCalledWith("escrow_ledger");
        expect(mockSupabase.insert).toHaveBeenCalledWith(expect.objectContaining({
            order_id: "order-uuid",
            type: "ESCROW_HOLD",
            amount: 300,
            status: "PENDING",
            metadata: expect.objectContaining({
                farmer_breakdown: [{ farmer_id: "farmer_1", amount: 300 }],
                farmer_tip: 0,
                scheduled_release_at: expect.any(String),
            }),
        }));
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

    describe("Webhook Early Exit & Escrow Hold Logic", () => {
        const payloadText = JSON.stringify({
            id: "event_123",
            event: "payment.captured",
            payload: {
                payment: {
                    entity: {
                        id: "pay_123",
                        order_id: "order_123",
                        amount: 10000,
                    }
                }
            }
        });
        const signature = generateSignature(payloadText);

        beforeEach(() => {
            mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
            mockSupabase.insert.mockResolvedValue({ error: null });
        });

        it("acknowledges a missing order with 200 without attempting a hold", async () => {
            // PGRST116 = zero rows for .single(): the order genuinely does not
            // exist. The route returns success (to stop Razorpay redelivery)
            // BEFORE the early-exit gate, so ensureEscrowHold never runs and
            // escrow_ledger is never queried.
            mockSupabase.single.mockResolvedValueOnce({ data: null, error: { code: 'PGRST116' } });

            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: payloadText,
                headers: { "x-razorpay-signature": signature },
            });
            const res = await POST(req);
            expect(res.status).toBe(200);
            expect(mockSupabase.from).not.toHaveBeenCalledWith("escrow_ledger");
            expect(mockSupabase.insert).not.toHaveBeenCalledWith(
                expect.objectContaining({ type: "ESCROW_HOLD" })
            );
        });

        it("calls ensureEscrowHold when already PAID", async () => {
            mockSupabase.single.mockResolvedValueOnce({
                data: { payment_status: "PAID", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            // Mock order details fetch for ensureEscrowHold
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", farmer_tip: 50, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
                error: null,
            });
            // mock count
            mockSupabase.in.mockResolvedValueOnce({ count: 0, error: null });
            
            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: payloadText,
                headers: { "x-razorpay-signature": signature },
            });
            const res = await POST(req);
            expect(res.status).toBe(200);
            expect(mockSupabase.from).toHaveBeenCalledWith("escrow_ledger");
        });
        
        it("skips the ESCROW_HOLD insert when one already exists (count > 0)", async () => {
            mockSupabase.single.mockResolvedValueOnce({
                data: { payment_status: "PAID", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", farmer_tip: 0, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
                error: null,
            });
            // A hold (or release) row already exists for this order — the
            // count gate must suppress a second write.
            mockSupabase.in.mockResolvedValueOnce({ count: 1, error: null });

            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: payloadText,
                headers: { "x-razorpay-signature": signature },
            });
            const res = await POST(req);
            expect(res.status).toBe(200);
            expect(mockSupabase.from).toHaveBeenCalledWith("escrow_ledger");
            expect(mockSupabase.insert).not.toHaveBeenCalledWith(
                expect.objectContaining({ type: "ESCROW_HOLD" })
            );
        });

        it("treats a failed count query as unsafe to insert (no hold write)", async () => {
            mockSupabase.single.mockResolvedValueOnce({
                data: { payment_status: "PAID", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", farmer_tip: 0, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
                error: null,
            });
            // Transient count-query failure (e.g. Supabase 5xx): the RC-2
            // guard must return early rather than read null as count=0 and
            // insert a potential duplicate.
            mockSupabase.in.mockResolvedValueOnce({ count: null, error: { message: "simulated count failure" } });

            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: payloadText,
                headers: { "x-razorpay-signature": signature },
            });
            const res = await POST(req);
            expect(res.status).toBe(200);
            expect(mockSupabase.insert).not.toHaveBeenCalledWith(
                expect.objectContaining({ type: "ESCROW_HOLD" })
            );
        });

        it("captures exception in Sentry on ESCROW_HOLD insert failure", async () => {
            mockSupabase.single.mockResolvedValueOnce({
                data: { payment_status: "PAID", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            // Mock order details
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", farmer_tip: 0, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
                error: null,
            });
            // Mock count gate
            mockSupabase.in.mockResolvedValueOnce({ count: 0, error: null });
            
            // Force insert error
            mockSupabase.insert.mockImplementation((data) => {
                if (data && data.type === 'ESCROW_HOLD') {
                    return Promise.resolve({ error: { message: "Simulated error", code: "500" } });
                }
                return Promise.resolve({ error: null });
            });
            
            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: payloadText,
                headers: { "x-razorpay-signature": signature },
            });
            await POST(req);
            
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const Sentry = require("@sentry/nextjs");
            expect(Sentry.captureMessage).toHaveBeenCalledWith(
                expect.stringContaining("Simulated error"),
                "error"
            );
        });

        it("ignores 23505 unique violation silently", async () => {
            mockSupabase.single.mockResolvedValueOnce({
                data: { payment_status: "PAID", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", farmer_tip: 0, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
                error: null,
            });
            mockSupabase.in.mockResolvedValueOnce({ count: 0, error: null });
            
            mockSupabase.insert.mockImplementation((data) => {
                if (data && data.type === 'ESCROW_HOLD') {
                    return Promise.resolve({ error: { message: "duplicate key", code: "23505" } });
                }
                return Promise.resolve({ error: null });
            });
            
            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: payloadText,
                headers: { "x-razorpay-signature": signature },
            });
            await POST(req);
            
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const Sentry = require("@sentry/nextjs");
            expect(Sentry.captureMessage).not.toHaveBeenCalledWith(
                expect.stringContaining("duplicate key"),
                "error"
            );
        });
    });

});
