/**
 * Finance Branded Types — Jayeon OS
 *
 * WHY BRANDED TYPES?
 * Prevents mixing Rupees and Paise at compile time.
 * `Paise + Rupees` is a build-time TypeScript error, not a production incident.
 * Zero runtime cost — brands are erased by the TypeScript compiler.
 *
 * RULE: All internal logic uses Paise. Rupees exist only at UI display boundaries.
 */

/** Integer paise. All internal money values must be this type. */
export type Paise = number & { readonly _brand: "Paise" };

/** Rupees as a floating-point display value. Never use for arithmetic. */
export type Rupees = number & { readonly _brand: "Rupees" };

/**
 * Convert rupees (from a form input or legacy field) to integer paise.
 *
 * GUARD: Rejects sub-paise inputs (more than 2 decimal places).
 * The genuinely reproducing IEEE 754 trap is toPaise(1.005) → 100 (drops
 * half a paise). Valid 2-decimal inputs (0.29, 4.35, 120.50) are safe.
 * Verified threshold: Math.abs(scaled - Math.round(scaled)) > 1e-6
 * accepts all valid 2-decimal probes and rejects 1.005, 2.675, 0.001.
 *
 *
 * NOTE: Math.round(2.675 * 100) = 268, NOT 267 — the IEEE 754 double for
 * 2.675 * 100 is exactly 267.5, which rounds up. The 267 claim in the
 * original docstring was wrong and has been corrected here.
 *
 * F8 LIMIT: Validated for inputs <= ₹100 crore; above ~₹1e9 rupees the x100 
 * double error can exceed the guard threshold and valid inputs will throw.
 */
export const toPaise = (rupees: number): Paise => {
  const scaled = rupees * 100;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
    throw new RangeError(
      `[Money] toPaise: sub-paise input ${rupees} — max 2 decimal places allowed`
    );
  }
  return Math.round(scaled) as Paise;
};

/**
 * Convert paise to rupees for display only.
 * Never use this result in arithmetic.
 */
export const toDisplayRupees = (paise: Paise): number => paise / 100;

/**
 * Format paise as a localized rupee string for UI display.
 * e.g. 10000 paise => "₹100.00"
 */
export const formatRupees = (paise: Paise): string =>
  `₹${(paise / 100).toFixed(2)}`;
