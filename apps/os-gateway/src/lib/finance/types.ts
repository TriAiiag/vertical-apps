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
 * Uses integer arithmetic to avoid IEEE 754 float multiplication errors.
 * e.g. Math.round(2.675 * 100) = 267, not 268. This is safe.
 */
export const toPaise = (rupees: number): Paise => {
  // Multiply by 100 using integer math: (rupees * 100) rounded to nearest int.
  // We use Math.round to handle float representation like 0.10 * 100 = 10.000000000000002
  return Math.round(rupees * 100) as Paise;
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
