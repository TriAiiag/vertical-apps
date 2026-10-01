/**
 * Money Primitive — Unit Tests
 *
 * Tests cover: allocation integrity, guard throws, edge cases.
 * These run in the existing Jest suite (apps/os-gateway/src/__tests__/).
 */

import { Money } from "../../lib/finance/money";
import { toPaise } from "../../lib/finance/types";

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

describe("Money.subtract", () => {
  it("subtracts correctly", () => {
    expect(Money.subtract(toPaise(100), toPaise(30))).toBe(7000);
  });

  it("throws if result would be negative", () => {
    expect(() => Money.subtract(toPaise(30), toPaise(100))).toThrow("[Money]");
  });
});

describe("Money.multiply", () => {
  it("multiplies by scalar and rounds", () => {
    // ₹100 * 1.18 (GST) = ₹118 = 11800p
    expect(Money.multiply(toPaise(100), 1.18)).toBe(11800);
  });

  it("handles the classic IEEE 754 trap: 2.675 * 100", () => {
    // toPaise(1) = 100 paise (₹1)
    // Math.round(100 * 2.675) = Math.round(267.5) = 268
    // The key: input is already integer paise, scalar multiplication is float
    // but Math.round makes it deterministic at this scale.
    expect(Money.multiply(toPaise(1), 2.675)).toBe(268);
  });
});

describe("Money.allocate", () => {
  it("allocates without losing paise (largest remainder)", () => {
    // ₹100 split 3 ways — 10000 / 3 = 3333.33...
    const [a, b, c] = Money.allocate(toPaise(100), [1, 1, 1]);
    expect(a + b + c).toBe(10000); // No paise lost
    expect(a).toBe(3334); // Largest remainder goes to first
    expect(b).toBe(3333);
    expect(c).toBe(3333);
  });

  it("handles unequal ratios (TCS allocation across farmers)", () => {
    // ₹1500 split 60/40
    const [a, b] = Money.allocate(toPaise(1500), [60, 40]);
    expect(a + b).toBe(150000);
    expect(a).toBe(90000); // 60%
    expect(b).toBe(60000); // 40%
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

  it("allocates ₹0 correctly", () => {
    const [a, b] = Money.allocate(0 as any, [1, 1]);
    expect(a).toBe(0);
    expect(b).toBe(0);
  });
});
