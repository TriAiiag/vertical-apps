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
            neq: jest.fn().mockReturnThis(),
            in: jest.fn().mockReturnThis(),
            delete: jest.fn().mockReturnThis(),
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
            created_at: Math.floor(Date.now() / 1000),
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
            created_at: Math.floor(Date.now() / 1000),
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

        // 3. Orders fetch: PENDING status (payment_status + status for the
        //    S1 discrimination select)
        mockSupabase.single
            .mockImplementationOnce(() => Promise.resolve({
                data: { payment_status: "PENDING", status: "AWAITING_PAYMENT", razorpay_payment_id: null },
                error: null,
            }))
            // 4. Order details fetch for ensureEscrowHold (needs the S1
            //    state-gate fields: PAID + non-CANCELLED)
            .mockImplementationOnce(() => Promise.resolve({
                data: {
                    id: "order_uuid",
                    payment_status: "PAID",
                    status: "PENDING_HARVEST",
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
            created_at: Math.floor(Date.now() / 1000),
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
                status: "AWAITING_PAYMENT",
                razorpay_payment_id: null,
                total_amount: 10000,
            },
            error: null,
        }));
        // S1 discrimination refetch: the concurrent winner left it PAID and
        // not CANCELLED → the audit-repair path runs.
        mockSupabase.single.mockImplementationOnce(() => Promise.resolve({
            data: { payment_status: "PAID", status: "PENDING_HARVEST" },
            error: null,
        }));
        // Mock for ensureEscrowHold (called during the concurrent transition
        // exit). NON-EMPTY order_items + the S1 state-gate fields: the
        // audit-repair must actually reach the insert (RC-1 / round-2 review
        // 6072902969) — with empty items or a non-PAID status the helper
        // returns before inserting and the payload assertion below would
        // silently pass on a deleted insert call.
        mockSupabase.single.mockImplementationOnce(() => Promise.resolve({
            data: {
                id: "order-uuid",
                payment_status: "PAID",
                status: "PENDING_HARVEST",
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
        }));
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

    it("R1: payment.failed compensates via the single transactional RPC (no blind release_inventory loop, no unguarded UPDATE)", async () => {
        const payloadText = JSON.stringify({
            id: EVENT_ID,
            created_at: Math.floor(Date.now() / 1000),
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

        // 3. The transactional RPC wins the PENDING→FAILED/CANCELLED
        //    transition (guard + stock restore + coupon expiry inside).
        mockSupabase.rpc.mockResolvedValueOnce({
            data: { success: true, outcome: "failed" },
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
        expect(data.success).toBe(true);

        // The ONE transactional RPC — not the old per-item loop
        expect(mockSupabase.rpc).toHaveBeenCalledWith(
            "fail_order_and_release_inventory",
            { p_razorpay_order_id: ORDER_ID }
        );
        expect(mockSupabase.rpc).not.toHaveBeenCalledWith(
            "release_inventory",
            expect.anything()
        );
        // No direct order UPDATE from the route — the state transition lives
        // inside the guarded RPC transaction
        expect(mockSupabase.update).not.toHaveBeenCalled();
    });

    it("R1: late payment.failed on a PAID order is a loud NO-OP (never cancels a captured-money order)", async () => {
        const payloadText = JSON.stringify({
            id: EVENT_ID,
            created_at: Math.floor(Date.now() / 1000),
            event: "payment.failed",
            payload: {
                payment: {
                    entity: { id: PAYMENT_ID, order_id: ORDER_ID }
                }
            }
        });
        const signature = generateSignature(payloadText);

        mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
        mockSupabase.insert.mockResolvedValue({ error: null });
        mockSupabase.rpc.mockResolvedValueOnce({
            data: { success: true, outcome: "already_terminal", payment_status: "PAID" },
            error: null,
        });

        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: payloadText,
            headers: { "x-razorpay-signature": signature },
        });

        const res = await POST(req);
        expect(res.status).toBe(200);

        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const Sentry = require("@sentry/nextjs");
        expect(Sentry.captureMessage).toHaveBeenCalledWith(
            expect.stringContaining("PAID order"),
            "error"
        );
        // No state change, no stock restore from the route
        expect(mockSupabase.update).not.toHaveBeenCalled();
        expect(mockSupabase.rpc).not.toHaveBeenCalledWith(
            "release_inventory",
            expect.anything()
        );
    });

    it("R1: duplicate payment.failed on an already-FAILED order is a benign no-op (no second stock restore)", async () => {
        const payloadText = JSON.stringify({
            id: EVENT_ID,
            created_at: Math.floor(Date.now() / 1000),
            event: "payment.failed",
            payload: {
                payment: {
                    entity: { id: PAYMENT_ID, order_id: ORDER_ID }
                }
            }
        });
        const signature = generateSignature(payloadText);

        mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
        mockSupabase.insert.mockResolvedValue({ error: null });
        mockSupabase.rpc.mockResolvedValueOnce({
            data: { success: true, outcome: "already_terminal", payment_status: "FAILED" },
            error: null,
        });

        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: payloadText,
            headers: { "x-razorpay-signature": signature },
        });

        const res = await POST(req);
        expect(res.status).toBe(200);

        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const Sentry = require("@sentry/nextjs");
        expect(Sentry.captureMessage).not.toHaveBeenCalledWith(
            expect.stringContaining("PAID order"),
            "error"
        );
    });

    it("R1: payment.failed for an unknown order acknowledges (stops redelivery)", async () => {
        const payloadText = JSON.stringify({
            id: EVENT_ID,
            created_at: Math.floor(Date.now() / 1000),
            event: "payment.failed",
            payload: {
                payment: {
                    entity: { id: PAYMENT_ID, order_id: ORDER_ID }
                }
            }
        });
        const signature = generateSignature(payloadText);

        mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
        mockSupabase.insert.mockResolvedValue({ error: null });
        mockSupabase.rpc.mockResolvedValueOnce({
            data: { success: false, reason: "order_not_found" },
            error: null,
        });

        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: payloadText,
            headers: { "x-razorpay-signature": signature },
        });

        const res = await POST(req);
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.success).toBe(true);
    });

    it("S3/S2: an RPC failure 503s, releases the claim, and writes the DLQ (retryable, not lost)", async () => {
        const payloadText = JSON.stringify({
            id: EVENT_ID,
            created_at: Math.floor(Date.now() / 1000),
            event: "payment.failed",
            payload: {
                payment: {
                    entity: { id: PAYMENT_ID, order_id: ORDER_ID }
                }
            }
        });
        const signature = generateSignature(payloadText);

        mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
        mockSupabase.insert.mockResolvedValue({ error: null });
        // The transactional RPC fails (circuit open / DB error) — the single
        // transaction rolled back, the order is untouched
        mockSupabase.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: "simulated RPC failure" },
        });

        const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
            method: "POST",
            body: payloadText,
            headers: { "x-razorpay-signature": signature },
        });

        const res = await POST(req);
        expect(res.status).toBe(503);

        // S2: the claim row is deleted so Razorpay's retry reprocesses
        expect(mockSupabase.from).toHaveBeenCalledWith("webhook_events");
        expect(mockSupabase.delete).toHaveBeenCalled();
        // R4: the payload is preserved in the (now real) DLQ table
        expect(mockSupabase.from).toHaveBeenCalledWith("webhook_dead_letter");
        expect(mockSupabase.insert).toHaveBeenCalledWith(
            expect.objectContaining({ event_id: EVENT_ID })
        );
    });

    describe("Webhook Early Exit & Escrow Hold Logic", () => {
        const payloadText = JSON.stringify({
            id: "event_123",
            created_at: Math.floor(Date.now() / 1000),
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
                data: { payment_status: "PAID", status: "PENDING_HARVEST", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            // Mock order details fetch for ensureEscrowHold (S1 gate fields
            // required: PAID + non-CANCELLED)
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", payment_status: "PAID", status: "PENDING_HARVEST", farmer_tip: 50, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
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
                data: { payment_status: "PAID", status: "PENDING_HARVEST", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", payment_status: "PAID", status: "PENDING_HARVEST", farmer_tip: 0, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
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
                data: { payment_status: "PAID", status: "PENDING_HARVEST", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", payment_status: "PAID", status: "PENDING_HARVEST", farmer_tip: 0, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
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
                data: { payment_status: "PAID", status: "PENDING_HARVEST", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            // Mock order details
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", payment_status: "PAID", status: "PENDING_HARVEST", farmer_tip: 0, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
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
                data: { payment_status: "PAID", status: "PENDING_HARVEST", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", payment_status: "PAID", status: "PENDING_HARVEST", farmer_tip: 0, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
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
        it("S1: ensureEscrowHold state gate suppresses the hold for a CANCELLED order (dead money)", async () => {
            mockSupabase.single.mockResolvedValueOnce({
                data: { payment_status: "PAID", status: "PENDING_HARVEST", razorpay_payment_id: "pay_123", total_amount: 10000 },
                error: null,
            });
            // Order details: CANCELLED — the S1 inner gate must refuse the
            // hold even though the caller asked for a repair.
            mockSupabase.single.mockResolvedValueOnce({
                data: { id: "order-uuid", payment_status: "PAID", status: "CANCELLED", farmer_tip: 0, order_items: [{ quantity: 1, price_locked: 100, product_id: "p1", products: { farmer_id: "f1" } }] },
                error: null,
            });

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
            // The count gate is never even reached — the state gate
            // returns before it.
            expect(mockSupabase.in).not.toHaveBeenCalled();
        });

        it("R2/S1: late capture on an expired-CANCELLED order — no transition, no hold, CRITICAL alert", async () => {
            const lateCapturePayload = JSON.stringify({
                id: "event_late_capture",
                created_at: Math.floor(Date.now() / 1000),
                event: "payment.captured",
                payload: {
                    payment: {
                        entity: {
                            id: "pay_late",
                            order_id: "order_expired",
                            amount: 10000,
                        }
                    }
                }
            });
            const lateSig = generateSignature(lateCapturePayload);

            mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
            mockSupabase.insert.mockResolvedValue({ error: null });

            // Order fetch: payment still PENDING but status CANCELLED (the
            // expiry sweep won) — the .neq('status','CANCELLED') arm must
            // block the resurrection.
            mockSupabase.single.mockImplementationOnce(() => Promise.resolve({
                data: { payment_status: "PENDING", status: "CANCELLED", razorpay_payment_id: null, total_amount: 10000 },
                error: null,
            }));
            // S1 discrimination refetch: still CANCELLED
            mockSupabase.single.mockImplementationOnce(() => Promise.resolve({
                data: { payment_status: "PENDING", status: "CANCELLED" },
                error: null,
            }));
            // The guarded transition resolves ZERO rows (mock default then)

            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: lateCapturePayload,
                headers: { "x-razorpay-signature": lateSig },
            });
            const res = await POST(req);
            expect(res.status).toBe(200);
            const data = await res.json();
            expect(data.success).toBe(true);

            // No escrow hold for dead money
            expect(mockSupabase.insert).not.toHaveBeenCalledWith(
                expect.objectContaining({ type: "ESCROW_HOLD" })
            );
            // Loud ops signal
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const Sentry = require("@sentry/nextjs");
            expect(Sentry.captureMessage).toHaveBeenCalledWith(
                expect.stringContaining("dead order"),
                "error"
            );
        });

        it("S4: refund.processed invokes mark_order_refunded", async () => {
            const refundPayload = JSON.stringify({
                id: "event_refund_1",
                created_at: Math.floor(Date.now() / 1000),
                event: "refund.processed",
                payload: {
                    refund: {
                        entity: {
                            id: "rfnd_1",
                            payment_id: "pay_123",
                            amount: 10000,
                        }
                    }
                }
            });
            const refundSig = generateSignature(refundPayload);

            mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
            mockSupabase.insert.mockResolvedValue({ error: null });
            mockSupabase.rpc.mockResolvedValueOnce({
                data: { success: true, outcome: "refunded", order_id: "order-uuid" },
                error: null,
            });

            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: refundPayload,
                headers: { "x-razorpay-signature": refundSig },
            });
            const res = await POST(req);
            expect(res.status).toBe(200);
            const data = await res.json();
            expect(data.success).toBe(true);
            expect(mockSupabase.rpc).toHaveBeenCalledWith(
                "mark_order_refunded",
                { p_razorpay_payment_id: "pay_123" }
            );
        });

        it("S2/R3: a non-23505 claim-insert failure 503s instead of processing unclaimable", async () => {
            mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
            // e.g. idempotency table unavailable — must NOT continue
            // processing without the dedup guard
            mockSupabase.insert.mockResolvedValueOnce({
                error: { code: "XX000", message: "relation does not exist" },
            });

            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: payloadText,
                headers: { "x-razorpay-signature": signature },
            });
            const res = await POST(req);
            expect(res.status).toBe(503);
            // No order processing happened
            expect(mockSupabase.rpc).not.toHaveBeenCalled();
            expect(mockSupabase.update).not.toHaveBeenCalled();
        });
    });

    // ─── W1 r164-D11: replay freshness, dual-secret rotation, fallthrough ────
    describe("W1 r164-D11: event-age freshness window (R-2)", () => {
        const buildEnvelope = (eventName: string, ageSec: number, eventId = "evt_age_check") =>
            JSON.stringify({
                id: eventId,
                created_at: Math.floor(Date.now() / 1000) - ageSec,
                event: eventName,
                payload: { payment: { entity: { id: PAYMENT_ID, order_id: ORDER_ID } } },
            });

        it("rejects an event older than 48h with 410 before any DB write (claim never inserted)", async () => {
            const stale = buildEnvelope("payment.captured", 49 * 3600);
            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: stale,
                headers: { "x-razorpay-signature": generateSignature(stale) },
            });
            const res = await POST(req);
            expect(res.status).toBe(410);
            const data = await res.json();
            expect(data.error).toBe("Event too old");
            expect(mockSupabase.from).not.toHaveBeenCalled();
        });

        it("rejects a future-dated event beyond the 5-minute skew tolerance with 400", async () => {
            const future = buildEnvelope("payment.captured", -10 * 60);
            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: future,
                headers: { "x-razorpay-signature": generateSignature(future) },
            });
            const res = await POST(req);
            expect(res.status).toBe(400);
            expect(mockSupabase.from).not.toHaveBeenCalled();
        });

        it("rejects an envelope with missing created_at (fail-closed) with 400", async () => {
            const noTs = JSON.stringify({
                id: "evt_no_ts",
                event: "payment.captured",
                payload: { payment: { entity: { id: PAYMENT_ID, order_id: ORDER_ID } } },
            });
            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: noTs,
                headers: { "x-razorpay-signature": generateSignature(noTs) },
            });
            const res = await POST(req);
            expect(res.status).toBe(400);
            expect(mockSupabase.from).not.toHaveBeenCalled();
        });

        it("accepts a fresh event that is within the window (age ~1min proceeds to claim)", async () => {
            const fresh = buildEnvelope("payment.captured", 60);
            mockSupabase.maybeSingle.mockResolvedValue({ data: { event_id: "evt_age_check" }, error: null });
            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: fresh,
                headers: { "x-razorpay-signature": generateSignature(fresh) },
            });
            const res = await POST(req);
            expect(res.status).toBe(200);
            const data = await res.json();
            expect(data.duplicated).toBe(true);
        });
    });

    describe("W1 r164-D11: dual-secret rotation (R-3)", () => {
        const PREVIOUS_SECRET = "old_webhook_secret_rotated_out";
        const buildSigned = (secret: string) => {
            const envelope = JSON.stringify({
                id: "evt_rotation_check",
                created_at: Math.floor(Date.now() / 1000),
                event: "payment.captured",
                payload: { payment: { entity: { id: PAYMENT_ID, order_id: ORDER_ID } } },
            });
            return {
                envelope,
                signature: crypto.createHmac("sha256", secret).update(envelope).digest("hex"),
            };
        };

        beforeEach(() => {
            process.env.RAZORPAY_WEBHOOK_SECRET_PREVIOUS = PREVIOUS_SECRET;
        });
        afterEach(() => {
            delete process.env.RAZORPAY_WEBHOOK_SECRET_PREVIOUS;
        });

        it("verifies an event signed with the PREVIOUS secret during the rotation window", async () => {
            const { envelope, signature } = buildSigned(PREVIOUS_SECRET);
            mockSupabase.maybeSingle.mockResolvedValue({ data: { event_id: "evt_rotation_check" }, error: null });
            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: envelope,
                headers: { "x-razorpay-signature": signature },
            });
            const res = await POST(req);
            // Reaches idempotency layer (not 403) — previous secret accepted.
            expect(res.status).toBe(200);
            const data = await res.json();
            expect(data.duplicated).toBe(true);
        });

        it("still rejects signatures valid under NEITHER current nor previous secret", async () => {
            const { envelope } = buildSigned(PREVIOUS_SECRET);
            const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                method: "POST",
                body: envelope,
                headers: {
                    "x-razorpay-signature": crypto
                        .createHmac("sha256", "attacker_unknown_secret")
                        .update(envelope)
                        .digest("hex"),
                },
            });
            const res = await POST(req);
            expect(res.status).toBe(403);
        });
    });

    describe("W1 r164-D11: unhandled event types log instead of silently passing (R-4)", () => {
        it("acknowledges an unhandled event type AND logs the coverage gap", async () => {
            const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
            try {
                const envelope = JSON.stringify({
                    id: "evt_unhandled_check",
                    created_at: Math.floor(Date.now() / 1000),
                    event: "payment.authorized",
                    payload: { payment: { entity: { id: PAYMENT_ID, order_id: ORDER_ID } } },
                });
                // Claim insert succeeds; no handler matches the type.
                mockSupabase.maybeSingle.mockResolvedValue({ data: null, error: null });
                mockSupabase.insert.mockResolvedValueOnce({ error: null });

                const req = new NextRequest("http://localhost:3000/api/orders/webhook", {
                    method: "POST",
                    body: envelope,
                    headers: { "x-razorpay-signature": generateSignature(envelope) },
                });
                const res = await POST(req);
                expect(res.status).toBe(200);
                expect(mockSupabase.rpc).not.toHaveBeenCalled();
                expect(mockSupabase.update).not.toHaveBeenCalled();
                expect(warnSpy).toHaveBeenCalledWith(
                    expect.stringContaining("UNHANDLED event type 'payment.authorized'")
                );
            } finally {
                warnSpy.mockRestore();
            }
        });
    });

});
