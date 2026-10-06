import Razorpay from "razorpay";
import { fireWithPolicy, razorpayPolicy } from "@/lib/resilience/policies";

/**
 * Unit contract (Phase 0a, integer-paise unification):
 * `amount` is INTEGER PAISA. The caller (CheckoutService) computes it from
 * `products.price_per_unit` (paise) × quantity + farmer_tip (paise), and this
 * method passes it to Razorpay verbatim — NO rupee→paise conversion here.
 * The historical `* 100` was the charge-side half of the rupee/paise
 * split-brain (audit T0-2): farmer-authored rows (paise) were charged 100×.
 */
export interface PaymentOrder {
    id: string;
    amount: number;
    currency: string;
    key: string;
}

export class PaymentProvider {
    static async createOrder(amount: number, receiptPrefix: string = 'order_rcpt'): Promise<PaymentOrder> {
        const RAZORPAY_KEY = process.env.RAZORPAY_KEY_ID;
        const RAZORPAY_SECRET = process.env.RAZORPAY_KEY_SECRET;
        
        if ((!RAZORPAY_KEY || !RAZORPAY_SECRET) && process.env.NODE_ENV === 'production') {
            console.warn(`[PaymentProvider] Production environment detected but no RAZORPAY keys found.`);
            throw new Error("Payment gateway is currently down. Please try again later.");
        }

        // Test mode fallback for dev
        if (!RAZORPAY_KEY || !RAZORPAY_SECRET) {
            return {
                id: `rzp_test_${Math.random().toString(36).substring(7)}`,
                amount: amount,
                currency: "INR",
                key: ""
            };
        }

        try {
            const instance = new Razorpay({
                key_id: RAZORPAY_KEY,
                key_secret: RAZORPAY_SECRET,
            });

            // #34 chaos layer: Razorpay order creation runs through the money-route
            // breaker (enforce default since the M-4 Phase-0 calibration — hang
            // protection is live; thresholds + provenance in docs/chaos/breaker-thresholds.md).
            const rzpOrder = await fireWithPolicy(razorpayPolicy, () =>
                instance.orders.create({
                    // Integer paise, verbatim (unit contract above).
                    amount: Math.round(amount),
                    currency: "INR",
                    receipt: `${receiptPrefix}_${Date.now()}`,
                })
            );

            return {
                id: rzpOrder.id,
                amount: amount,
                currency: "INR",
                key: RAZORPAY_KEY
            };
        } catch (rzpErr: any) {
            console.error("[PaymentProvider] Razorpay Order Creation Failed:", rzpErr);
            throw new Error("Payment initialization failed.");
        }
    }
}
