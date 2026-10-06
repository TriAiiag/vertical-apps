/**
 * Money — Pure Arithmetic Primitive for Jayeon OS
 *
 * WHY THIS FILE EXISTS:
 * JavaScript's IEEE 754 floating-point arithmetic is not safe for money.
 * Raw `Math.round()` scattered across files provides no unit safety.
 * This module provides a single, auditable, zero-dependency solution.
 *
 * CONTRACT:
 * - All inputs must be non-negative integer Paise (enforced at runtime by assertPaise).
 * - All outputs are integer Paise.
 * - Throws immediately on invalid input — no silent rounding of floats.
 *
 * NOTE ON dinero.js (decision record, Sep 30 2026):
 * Internal primitive chosen over dinero.js for Phase 0. Upgrade trigger:
 * multi-currency, locale formatting, or compound GST. See PR #72 addendum.
 */

import { Paise } from "./types";

/**
 * Runtime guard — throws on any non-integer or negative value.
 * Catches float corruption at the source instead of silently propagating it.
 */
function assertPaise(value: number, label: string): asserts value is Paise {
  if (!Number.isInteger(value)) {
    throw new RangeError(
      `[Money] ${label} must be an integer (paise). Got: ${value} (float detected — unit mismatch or upstream float leak?)`
    );
  }
  if (value < 0) {
    throw new RangeError(
      `[Money] ${label} must be non-negative. Got: ${value}`
    );
  }
}

export const Money = {
  /**
   * Add two paise amounts. Throws on float input.
   */
  add: (a: Paise, b: Paise): Paise => {
    assertPaise(a, "a");
    assertPaise(b, "b");
    return (a + b) as Paise;
  },

  /**
   * Subtract b from a. Throws if result would be negative.
   * Use for refunds and discounts.
   */
  subtract: (a: Paise, b: Paise): Paise => {
    assertPaise(a, "a");
    assertPaise(b, "b");
    if (b > a) {
      throw new RangeError(
        `[Money] subtract: b (${b}) > a (${a}). Money cannot go negative.`
      );
    }
    return (a - b) as Paise;
  },

  /**
   * Multiply a paise amount by a plain scalar (e.g., quantity, tax rate).
   * Result is rounded to the nearest integer paise.
   *
   * Example: Money.multiply(10000p, 1.18) = 11800p (₹100 × 18% GST)
   *
   * F7 FIX: Scalar must be finite and non-negative.
   */
  multiply: (amount: Paise, scalar: number): Paise => {
    assertPaise(amount, "amount");
    if (!Number.isFinite(scalar)) {
      throw new RangeError(`[Money] multiply: scalar must be finite, got ${scalar}`);
    }
    if (scalar < 0) {
      throw new RangeError(`[Money] multiply: scalar cannot be negative, got ${scalar}`);
    }
    const result = Math.round(amount * scalar);
    if (!Number.isSafeInteger(result)) {
      throw new RangeError(`[Money] multiply: result exceeded safe integer limits.`);
    }
    return result as Paise;
  },

  /**
   * Largest-share-first allocation — splits an amount across multiple
   * recipients using integer arithmetic. No paise is ever lost.
   *
   * NAMING NOTE (verified counterexample, SUPER Z review F3):
   * This is NOT true largest-remainder. True LR sorts by fractional part
   * and gives the extra paise to whoever has the highest fractional share.
   * This implementation sorts by share SIZE and gives extras to the largest
   * recipients. For equal-ratio splits the results are identical; for unequal
   * ratios (e.g. [5,6]) the extra paise goes to the larger share, not the
   * larger fractional remainder. This is a deliberate policy choice for
   * farmer TCS splits (favor larger payout) and is documented here
   * rather than renamed to avoid breaking existing call sites.
   *
   * Counterexample (documented, not a bug):
   *   Money.allocate(1000p, [5, 6]) => [454, 546]
   *   True LR would give:           => [455, 545]
   *   Both sum to 1000 ✓
   *
   * Example (3-way equal split):
   *   Money.allocate(10000p, [1, 1, 1]) => [3334, 3333, 3333]  Sum=10000 ✓
   */
  allocate: (amount: Paise, ratios: number[]): Paise[] => {
    assertPaise(amount, "amount");
    if (ratios.length === 0) {
      throw new RangeError("[Money] allocate: ratios array cannot be empty.");
    }
    if (ratios.some((r) => r < 0)) {
      throw new RangeError("[Money] allocate: all ratios must be non-negative.");
    }
    const total = ratios.reduce((s, r) => s + r, 0);
    if (total === 0) {
      throw new RangeError("[Money] allocate: ratio total cannot be zero.");
    }

    // F1 fix (SUPER Z review): declare remainder as plain number to avoid
    // branded-type inference error when TypeScript sees `remainder -= share`.
    let remainder: number = amount;
    const shares: number[] = ratios.map((r) => {
      const share = Math.floor((amount * r) / total);
      remainder -= share;
      return share;
    });

    // Distribute leftover paise to the largest-share recipients first
    const sorted = shares
      .map((share, i) => ({ share, i }))
      .sort((a, b) => b.share - a.share);

    for (let i = 0; i < remainder; i++) {
      shares[sorted[i % sorted.length].i]++;
    }

    return shares.map(s => s as Paise);
  },
};
