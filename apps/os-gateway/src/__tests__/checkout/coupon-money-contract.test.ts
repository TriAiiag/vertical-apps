/**
 * Phase 0b (#74 F1) — coupon arithmetic through the Money primitive.
 *
 * Pins the checkout coupon path that paise-contract.test.ts does not cover:
 *   1. Percentage coupon: 10% off ₹100 (10000p) → discount 1000p, charge 9000p.
 *   2. Fixed coupon from a DB-style STRING value ("700") → charge 9300p.
 *   3. Over-100% percentage coupon CLAMPS to zero (not negative, not a 500).
 *   4. Corrupt fixed coupon (null discount_value) FAILS LOUD (doctrine:
 *      silent no-discount via null coercion is the pre-0b behavior we
 *      deliberately removed).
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

import { CheckoutService } from "@/features/checkout/checkout-service";
import { getSupabaseServerAdmin } from "@/lib/supabase";

const PAISE_100 = 10000;
const PAISE_TIP_10 = 1000;

let mockSupabase: any;
let mockSingle: jest.Mock;
let mockIn: jest.Mock;

const baseItem = { id: "prod-1", name: "Tomato", quantity: 1 };

async function runCheckout(couponCode: string) {
    return CheckoutService.processCheckout({
        items: [baseItem],
        farmerTip: PAISE_TIP_10,
        customerName: "Test Customer",
        customerPhone: "9999999999",
        customerAddress: "1 Test Lane, Hyderabad",
        matchedCluster: null,
        isApplyingTeamPrice: false,
        clientTotal: PAISE_100 + PAISE_TIP_10,
        ip: "127.0.0.1",
        idempotencyKey: null,
        // r128 (C1): coupon charge pins run in the RAZORPAY lane.
        paymentMethod: "RAZORPAY",
        couponCode,
    });
}

describe("Phase 0b — coupon money contract", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.RAZORPAY_KEY_ID = "rzp_test_key";
        process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret";
        process.env.ADMIN_SESSION_SECRET = "test-admin-session-secret";
        mockCreateOrder.mockResolvedValue({ id: "order_RZP_TEST_1" });

        mockSingle = jest.fn();
        mockIn = jest.fn().mockResolvedValue({
            // ₹100/kg tomato — the canonical paise-contract fixture row.
            data: [{ id: "prod-1", price_per_unit: PAISE_100, available_quantity: 50, unit: "kg" }],
            error: null,
        });
        mockSupabase = {
            from: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            in: mockIn,
            or: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: mockSingle,
        };
        (getSupabaseServerAdmin as jest.Mock).mockReturnValue(mockSupabase);
    });

    it("10% coupon on ₹100 → discount 1000p → charge 9000p + 1000p tip = 10000p", async () => {
        mockSingle.mockResolvedValue({ data: {
            id: "c1", discount_type: "percentage", discount_value: 10,
            min_order_value: 5000, max_uses: null,
        }});
        const { response } = await runCheckout("SAVE10");
        expect(mockCreateOrder).toHaveBeenCalledWith(
            expect.objectContaining({ amount: 9000 + PAISE_TIP_10 })
        );
        expect(response.verifiedTotal).toBe(9000);
    });

    it("fixed coupon with DB-style STRING value '700' → charge 9300p + tip", async () => {
        mockSingle.mockResolvedValue({ data: {
            id: "c2", discount_type: "fixed", discount_value: "700",
            min_order_value: 5000, max_uses: null,
        }});
        const { response } = await runCheckout("FLAT7");
        expect(mockCreateOrder).toHaveBeenCalledWith(
            expect.objectContaining({ amount: 9300 + PAISE_TIP_10 })
        );
        expect(response.verifiedTotal).toBe(9300);
    });

    it("over-100% coupon CLAMPS to zero total (no negative, no 500)", async () => {
        mockSingle.mockResolvedValue({ data: {
            id: "c3", discount_type: "percentage", discount_value: 150,
            min_order_value: 0, max_uses: null,
        }});
        const { response } = await runCheckout("BROKEN150");
        expect(mockCreateOrder).toHaveBeenCalledWith(
            expect.objectContaining({ amount: 0 + PAISE_TIP_10 })
        );
        expect(response.verifiedTotal).toBe(0);
    });

    it("corrupt fixed coupon (null value) FAILS LOUD instead of silent no-discount", async () => {
        mockSingle.mockResolvedValue({ data: {
            id: "c4", discount_type: "fixed", discount_value: null,
            min_order_value: 0, max_uses: null,
        }});
        await expect(runCheckout("CORRUPT")).rejects.toThrow();
    });
});
