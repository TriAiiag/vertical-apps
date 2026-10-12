/**
 * Phase 0a — integer-paise unification contract test (issue #65, row 0a).
 *
 * THE TRIPWIRE (as registered): "a ₹100-order fixture asserts
 * charge=10000p, refund=10000p."
 *
 * Pins every boundary of the money path to integer paise:
 *   1. CHARGE: PaymentProvider.createOrder passes the amount to Razorpay
 *      VERBATIM — the pre-0a `* 100` (rupee assumption) charged farmer-
 *      authored rows 100x their price.
 *   2. CHECKOUT ARITHMETIC: a ₹100 product (price_per_unit=10000p) with a
 *      ₹10 tip (1000p) persists totalAmount=11000p and charges 11000p —
 *      the pre-0a code persisted a 2-decimal RUPEE-magnitude number that
 *      every paise consumer (refund/release/digest/farmer displays) then
 *      misread by 100x.
 *   3. TCS: the statutory ₹50-lakh threshold is 500_000_000 PAISE — the
 *      pre-0a 5_000_000 constant read against paise payouts tripped at an
 *      effective ₹50,000.
 *   4. CLIENT BOUNDARY: MIN_ORDER_AMOUNT is 10000p (₹100), and the
 *      checkout route's zod bounds accept 5000p tips and reject 5001p /
 *      fractional tips (the pre-0a max(1000) was rupee-magnitude).
 *
 * The REFUND half of the tripwire (₹100 → refund 10000p unmultiplied) is
 * pinned in __tests__/payout/refund-unit-pin.test.ts with a ₹1,000 fixture;
 * the two files together cover both registered fixtures.
 */

jest.mock("@/lib/resilience/policies", () => ({
    fireWithPolicy: (_policy: any, fn: () => Promise<unknown>) => fn(),
    rpcWithPolicy: (_name: any, fn: () => Promise<unknown>) => fn(),
    razorpayPolicy: { fire: (fn: () => Promise<unknown>) => fn() },
}));

const mockCreateOrder = jest.fn();

jest.mock("razorpay", () => {
    return jest.fn().mockImplementation(() => ({
        orders: { create: mockCreateOrder },
        payments: { refund: jest.fn(), fetch: jest.fn() },
    }));
});

jest.mock("@/lib/supabase");
jest.mock("@/features/checkout/order-persister", () => ({
    OrderPersister: {
        persistOrder: jest.fn().mockResolvedValue("order-uuid-1"),
        getCachedResponse: jest.fn().mockResolvedValue(null),
        cacheResponse: jest.fn().mockResolvedValue(undefined),
    },
}));

import fs from "fs";
import path from "path";
import { PaymentProvider } from "@/features/checkout/payment-provider";
import { CheckoutService } from "@/features/checkout/checkout-service";
import { calculateTCS, TCS_THRESHOLD_50LAKH } from "@/lib/compliance/tcs-service";
import { MIN_ORDER_AMOUNT } from "@/lib/feature-flags";
import { getSupabaseServerAdmin } from "@/lib/supabase";

// ── The register's fixture: ₹100, expressed once, in paise ──────────────
const RUPEES_100_IN_PAISE = 10000;
const RUPEES_10_TIP_IN_PAISE = 1000;

let mockSupabase: any;

describe("Phase 0a — integer-paise contract across the money path", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.RAZORPAY_KEY_ID = "rzp_test_key";
        process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret";
        process.env.ADMIN_SESSION_SECRET = "test-admin-session-secret";

        mockCreateOrder.mockResolvedValue({ id: "order_RZP_TEST_1" });

        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            in: jest.fn().mockResolvedValue({
                // ₹100/kg tomato, 50kg available — the canonical row the
                // farmer form writes (×100 at input).
                data: [{ id: "prod-1", price_per_unit: RUPEES_100_IN_PAISE, available_quantity: 50, unit: "kg" }],
                error: null,
            }),
            or: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: jest.fn(),
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);
    });

    it("CHARGE: ₹100 → Razorpay order.amount === 10000 paise, verbatim", async () => {
        await PaymentProvider.createOrder(RUPEES_100_IN_PAISE, "order_rcpt");
        expect(mockCreateOrder).toHaveBeenCalledTimes(1);
        // THE PIN — the pre-0a code sent 1,000,000 here (100x overcharge on
        // farmer-authored rows).
        expect(mockCreateOrder).toHaveBeenCalledWith(
            expect.objectContaining({ amount: RUPEES_100_IN_PAISE, currency: "INR" })
        );
    });

    it("CHECKOUT: ₹100 product + ₹10 tip → charges 11000p, verifiedTotal=10000p, tip=1000p", async () => {
        const { response } = await CheckoutService.processCheckout({
            items: [{ id: "prod-1", name: "Tomato", quantity: 1 }],
            farmerTip: RUPEES_10_TIP_IN_PAISE,
            customerName: "Test Customer",
            customerPhone: "9999999999",
            customerAddress: "1 Test Lane, Hyderabad",
            matchedCluster: null,
            isApplyingTeamPrice: false,
            clientTotal: RUPEES_100_IN_PAISE + RUPEES_10_TIP_IN_PAISE,
            ip: "127.0.0.1",
            idempotencyKey: null,
            // r128 (C1): these pins assert the CHARGE side, so the fixture
            // must explicitly request the online-payment lane. The service
            // default is COD (web Pay-on-Harvest) which never calls
            // PaymentProvider.createOrder.
            paymentMethod: "RAZORPAY",
        });

        // Charged the paise total verbatim (no rupee ×100 anywhere).
        expect(mockCreateOrder).toHaveBeenCalledWith(
            expect.objectContaining({ amount: RUPEES_100_IN_PAISE + RUPEES_10_TIP_IN_PAISE })
        );
        // Response carries integer paise (no 2-decimal rupee rounding).
        expect(response.verifiedTotal).toBe(RUPEES_100_IN_PAISE);
        expect(response.farmerTip).toBe(RUPEES_10_TIP_IN_PAISE);
    });

    it("COD (web default): NO Razorpay order created; response omits razorpay fields", async () => {
        // r128 (C1): the web storefront is Pay-on-Harvest. The strict schema
        // never accepted paymentMethod, so every web order was created
        // RAZORPAY/PENDING with an orphan Razorpay order it could never pay.
        // Pin the corrected default: no charge attempt, no razorpay keys.
        const { response } = await CheckoutService.processCheckout({
            items: [{ id: "prod-1", name: "Tomato", quantity: 1 }],
            farmerTip: 0,
            customerName: "Test Customer",
            customerPhone: "9999999999",
            customerAddress: "1 Test Lane, Hyderabad",
            matchedCluster: null,
            isApplyingTeamPrice: false,
            clientTotal: RUPEES_100_IN_PAISE,
            ip: "127.0.0.1",
            idempotencyKey: null,
        });
        expect(mockCreateOrder).not.toHaveBeenCalled();
        expect(response.paymentMethod).toBe("COD");
        expect(response).not.toHaveProperty("razorpayOrderId");
        expect(response).not.toHaveProperty("razorpayKeyId");
        expect(response.verifiedTotal).toBe(RUPEES_100_IN_PAISE);
    });

    it("CHECKOUT: persisted order total is integer paise (order-persister receives 11000)", async () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { OrderPersister } = require("@/features/checkout/order-persister");
        await CheckoutService.processCheckout({
            items: [{ id: "prod-1", name: "Tomato", quantity: 1 }],
            farmerTip: RUPEES_10_TIP_IN_PAISE,
            customerName: "Test Customer",
            customerPhone: "9999999999",
            customerAddress: "1 Test Lane, Hyderabad",
            matchedCluster: null,
            isApplyingTeamPrice: false,
            clientTotal: 11000,
            ip: "127.0.0.1",
            idempotencyKey: null,
            // r128 (C1): these pins assert the CHARGE side, so the fixture
            // must explicitly request the online-payment lane. The service
            // default is COD (web Pay-on-Harvest) which never calls
            // PaymentProvider.createOrder.
            paymentMethod: "RAZORPAY",
        });
        expect(OrderPersister.persistOrder).toHaveBeenCalledWith(
            expect.objectContaining({ totalAmount: 11000, farmerTip: RUPEES_10_TIP_IN_PAISE })
        );
    });

    it("TCS: ₹50 lakh statutory threshold is 500,000,000 PAISE", () => {
        expect(TCS_THRESHOLD_50LAKH).toBe(500_000_000);

        // ₹49,99,000 turnover + ₹1,000 payout → no TCS (below ₹50L).
        const below = calculateTCS(100_000, 499_900_000, true, "2026-27");
        expect(below.is_threshold_exceeded).toBe(false);
        expect(below.tcs_amount).toBe(0);

        // Crossing the line: prior ₹49,99,500 + ₹1,000 payout → taxable ₹500
        // at 0.1% with PAN = ₹0.50 = 50p (integer paise rounding).
        const crossing = calculateTCS(100_000, 499_950_000, true, "2026-27");
        expect(crossing.is_threshold_exceeded).toBe(true);
        expect(crossing.tcs_amount).toBe(50);
        expect(crossing.net_payout).toBe(100_000 - 50);
    });

    it("CLIENT BOUNDARY: MIN_ORDER_AMOUNT is ₹100 in paise", () => {
        expect(MIN_ORDER_AMOUNT).toBe(10000);
    });

    it("ZOD BOUNDARY: checkout route accepts 5000p tips, rejects 5001p and fractional tips", () => {
        // Source-level pin (same pattern as m5-push-register-route.test.ts):
        // the route module keeps its schema private, so we pin the bounds
        // textually — the pre-0a bound was max(1000), rupee-magnitude.
        const src = fs.readFileSync(
            path.join(__dirname, "../../app/api/orders/checkout/route.ts"),
            "utf8"
        );
        expect(src).toMatch(/farmerTip:\s*z\.number\(\)\.int\(\)\.min\(0\)\.max\(5000\)\.optional\(\)/);
        expect(src).toMatch(/totalAmount:\s*z\.number\(\)\.int\(\)\.nonnegative\(\)/);
        // And the old rupee-magnitude bound is gone.
        expect(src).not.toMatch(/max\(1000\)\.optional\(\)/);
    });
});
