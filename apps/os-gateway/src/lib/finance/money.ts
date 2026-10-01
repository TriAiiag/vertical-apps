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
 * WHAT IS NOT IN THIS FILE:
 * - No external dependencies (dinero.js, currency.js break RSC serialization).
 * - No Rupee arithmetic (only UI display boundary code uses Rupees).
 * - No formatting (see types.ts for formatRupees).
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
   * Prefer this over raw `+` so that the compiler enforces Paise types
   * and the runtime guard catches any upstream float leaks.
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
   */
  multiply: (amount: Paise, scalar: number): Paise => {
    assertPaise(amount, "amount");
    return Math.round(amount * scalar) as Paise;
  },

  /**
   * Largest-remainder allocation — splits an amount across multiple
   * recipients using integer arithmetic. No paise is ever lost to rounding.
   *
   * This is the ONLY safe way to split money. Never use raw `/` division.
   *
   * Example (coupon split across 3 order items):
   *   Money.allocate(10000 as Paise, [1, 1, 1]) => [3334, 3333, 3333]
   *   Sum = 10000 ✓ (not 9999 as raw division would produce)
   *
   * Example (TCS allocation across farmers):
   *   Money.allocate(150000 as Paise, [60, 40]) => [90000, 60000]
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

    let remainder = amount;
    const shares = ratios.map((r) => {
      const share = Math.floor((amount * r) / total);
      remainder -= share;
      return share;
    });

    // Distribute leftover paise to the largest-share recipients first
    // (classic "largest remainder" method — deterministic, no paise lost)
    const sorted = shares
      .map((share, i) => ({ share, i }))
      .sort((a, b) => b.share - a.share);

    for (let i = 0; i < remainder; i++) {
      shares[sorted[i % sorted.length].i]++;
    }

    return shares.map(s => s as unknown as Paise);
  },
};
