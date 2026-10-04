/**
 * Money Primitive — Unit Tests
 *
 * Covers: arithmetic guards, allocation integrity, edge cases,
 * IEEE 754 probe cases, schema parse/reject, SUPER Z F3/F4/F5 probes.
 */

import { Money } from "../../lib/finance/money";
import { toPaise } from "../../lib/finance/types";
import { paiseSchema, paiseFromDbSchema } from "../../lib/finance/schemas";

// ---------------------------------------------------------------------------
// toPaise (types.ts)
// ---------------------------------------------------------------------------
describe("toPaise", () => {
  it("converts whole rupees to paise", () => {
    expect(toPaise(100)).toBe(10000);
    expect(toPaise(0)).toBe(0);
  });

  it("converts valid 2-decimal rupees correctly", () => {
    expect(toPaise(0.29)).toBe(29);
    expect(toPaise(4.35)).toBe(435);
    expect(toPaise(2.67)).toBe(267);
    expect(toPaise(0.1)).toBe(10);
    expect(toPaise(120.50)).toBe(12050);
  });

  it("2.675 has 3 decimal places — toPaise correctly throws (sub-paise guard)", () => {
    // 2.675 rupees = 267.5 paise — impossible, paise are integers.
    // The sub-paise guard catches this. The IEEE 754 value of 2.675*100 = 267.5
    // rounds to 268, but the input itself is invalid (3 decimal places).
    // The docstring correction (268 not 267) is proven in Money.multiply tests.
    expect(() => toPaise(2.675)).toThrow("[Money] toPaise");
  });

  it("throws on sub-paise input — the real IEEE 754 trap (SUPER Z F4)", () => {
    // 1.005 * 100 = 100.49999999999999 in IEEE 754 → rounds to 100, loses 0.5p
    expect(() => toPaise(1.005)).toThrow("[Money] toPaise");
    expect(() => toPaise(0.001)).toThrow("[Money] toPaise");
    expect(() => toPaise(1.015)).toThrow("[Money] toPaise");
  });
});

// ---------------------------------------------------------------------------
// Money.add
// ---------------------------------------------------------------------------
describe("Money.add", () => {
  it("adds two paise amounts correctly", () => {
    expect(Money.add(toPaise(100), toPaise(50))).toBe(15000);
  });

  it("throws on float input", () => {
    expect(() => Money.add(10.5 as any, toPaise(100))).toThrow("[Money]");
  });

  it("throws on negative input", () => {
    expect(() => Money.add(-100 as any, toPaise(100))).toThrow("[Money]");
  });
});

// ---------------------------------------------------------------------------
// Money.subtract
// ---------------------------------------------------------------------------
describe("Money.subtract", () => {
  it("subtracts correctly", () => {
    expect(Money.subtract(toPaise(100), toPaise(30))).toBe(7000);
  });

  it("throws if result would be negative", () => {
    expect(() => Money.subtract(toPaise(30), toPaise(100))).toThrow("[Money]");
  });
});

// ---------------------------------------------------------------------------
// Money.multiply
// ---------------------------------------------------------------------------
describe("Money.multiply", () => {
  it("multiplies by scalar and rounds (GST example)", () => {
    expect(Money.multiply(toPaise(100), 1.18)).toBe(11800);
  });

  it("toPaise(1) * 2.675 = 268 (correct, pins SUPER Z F4 correction)", () => {
    expect(Money.multiply(toPaise(1), 2.675)).toBe(268);
  });

  it("throws on NaN scalar (SUPER Z F7)", () => {
    expect(() => Money.multiply(toPaise(100), NaN)).toThrow("[Money] multiply");
  });

  it("throws on Infinity scalar (SUPER Z F7)", () => {
    expect(() => Money.multiply(toPaise(100), Infinity)).toThrow("[Money] multiply");
  });

  it("throws on negative scalar (SUPER Z F7)", () => {
    expect(() => Money.multiply(toPaise(100), -1)).toThrow("[Money] multiply");
  });
});

// ---------------------------------------------------------------------------
// Money.allocate
// ---------------------------------------------------------------------------
describe("Money.allocate", () => {
  it("3-way equal split: no paise lost", () => {
    const [a, b, c] = Money.allocate(toPaise(100), [1, 1, 1]);
    expect(a + b + c).toBe(10000);
    expect(a).toBe(3334);
    expect(b).toBe(3333);
    expect(c).toBe(3333);
  });

  it("TCS allocation 60/40: correct shares", () => {
    const [a, b] = Money.allocate(toPaise(1500), [60, 40]);
    expect(a + b).toBe(150000);
    expect(a).toBe(90000);
    expect(b).toBe(60000);
  });

  it("SUPER Z F3 counterexample: [5,6]/1000p — documents actual behavior", () => {
    // Largest-share-first (not true LR): extra paise goes to biggest share (6).
    // True LR would give [455, 545]. Both sum to 1000 (lossless invariant holds).
    const [a, b] = Money.allocate(1000 as any, [5, 6]);
    expect(a + b).toBe(1000); // lossless — this is the critical invariant
    expect(a).toBe(454);      // documents actual behavior, not a bug
    expect(b).toBe(546);
  });

  it("allocates ₹0 correctly", () => {
    const [a, b] = Money.allocate(0 as any, [1, 1]);
    expect(a).toBe(0);
    expect(b).toBe(0);
  });

  it("throws on empty ratios", () => {
    expect(() => Money.allocate(toPaise(100), [])).toThrow("[Money]");
  });

  it("throws on zero-sum ratios", () => {
    expect(() => Money.allocate(toPaise(100), [0, 0])).toThrow("[Money]");
  });

  it("throws on negative ratio", () => {
    expect(() => Money.allocate(toPaise(100), [1, -1])).toThrow("[Money]");
  });
});

// ---------------------------------------------------------------------------
// paiseSchema (schemas.ts) — SUPER Z F5 probes
// ---------------------------------------------------------------------------
describe("paiseSchema", () => {
  it("accepts valid integer paise", () => {
    expect(paiseSchema.parse(10000)).toBe(10000);
    expect(paiseSchema.parse(0)).toBe(0);
  });

  it("rejects floats", () => {
    expect(paiseSchema.safeParse(10.5).success).toBe(false);
  });

  it("rejects negative values", () => {
    expect(paiseSchema.safeParse(-100).success).toBe(false);
  });

  it("rejects non-numbers", () => {
    expect(paiseSchema.safeParse("10000").success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// paiseFromDbSchema (schemas.ts) — SUPER Z F5: safeParse must NOT throw
// ---------------------------------------------------------------------------
describe("paiseFromDbSchema", () => {
  it("accepts integer string from DB", () => {
    expect(paiseFromDbSchema.parse("10000")).toBe(10000);
  });

  it("accepts integer number from DB", () => {
    expect(paiseFromDbSchema.parse(10000)).toBe(10000);
  });

  it("safeParse returns {success:false} on float string — no throw (F5 fix)", () => {
    const result = paiseFromDbSchema.safeParse("10.5");
    expect(result.success).toBe(false);
    // Must NOT throw — if this line executes, F5 is fixed
  });

  it("safeParse returns {success:false} on garbage — no throw", () => {
    const result = paiseFromDbSchema.safeParse("garbage");
    expect(result.success).toBe(false);
  });

  it("safeParse returns {success:false} on negative", () => {
    const result = paiseFromDbSchema.safeParse(-100);
    expect(result.success).toBe(false);
  });
});
