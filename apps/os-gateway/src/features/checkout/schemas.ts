/**
 * Checkout request schemas — the authoritative contract (r134, issue #103).
 *
 * Extracted VERBATIM from the checkout route (pure code motion, zero
 * behavior change) so the contract test can import them without mounting
 * the route. The route imports them back from here — single source.
 *
 * The TypeScript client mirror lives in @jayeone/shared-logic payment.ts;
 * __tests__/checkout/payment-mirror.contract.test.ts locks the two
 * together (plus the DB CHECK constraints) so the mirror cannot drift.
 */
import { z } from "@/lib/security/validation";

export const checkoutItemSchema = z.object({
    id: z.string().nullable().optional(),
    name: z.string().min(1).max(160),
    // P0-1: Allow positive dyadic quarter multiples (0.25, 0.50, 0.75, 1.0...)
    // for weight-based produce (kg). Packaged / non-kg goods are checked
    // unit-specifically at price-resolver level.
    quantity: z.number().positive().multipleOf(0.25).max(1000),
    teamPrice: z.number().nonnegative().optional(),
    individualPrice: z.number().nonnegative().optional(),
}).strict();

export const checkoutPayloadSchema = z.object({
    customerName: z.string().min(2).max(100),
    customerPhone: z.string().min(10).max(20),
    customerAddress: z.string().min(5).max(500),
    items: z.array(checkoutItemSchema).min(1).max(50),
    // Phase 0a: totalAmount (client display total) and farmerTip are INTEGER
    // PAISA. Tip ceiling 5000p = ₹50 (the storefront's largest preset tip);
    // the old max(1000) bound was rupee-magnitude and would reject every
    // paise tip above ₹10.
    totalAmount: z.number().int().nonnegative(),
    matchedCluster: z.object({ id: z.string().min(1) }).optional().nullable(),
    isApplyingTeamPrice: z.boolean().optional(),
    farmerTip: z.number().int().min(0).max(5000).optional(),
    couponCode: z.string().optional(),
    // r128 (C1 fix, issue #103): the payment rail is now part of the
    // checkout contract. Absent = RAZORPAY (unchanged behavior for every
    // existing caller — simu scenarios, scripts, the mobile SPA). The web
    // storefront sends 'COD' for its documented "Pay on Harvest" flow.
    paymentMethod: z.enum(['RAZORPAY', 'COD']).optional(),
}).strict();
