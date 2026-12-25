// =====================================================================
// WO-IC-001 FINAL (T4) — T-C1: canonical phone equivalence, recycled
// numbers, invalid/ambiguous input (app-side unit oracle).
// Authority: #145/7196510756 (W3/J3), #145/7198295045.
// =====================================================================

import {
  normalizeIndiaPhone,
  legacyLookupVariants,
} from "../../lib/phone-normalizer";

describe("T-C1: normalizeIndiaPhone canonical equivalence", () => {
  const EQUIVALENT = [
    ["+919876543210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["9876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["+91 98765 43210", "+919876543210"],
    ["+91-987-654-3210", "+919876543210"],
    ["  +919876543210  ", "+919876543210"],
    ["98765.43210", "+919876543210"],
  ];

  it.each(EQUIVALENT)("canonicalizes %s -> %s", (input, expected) => {
    expect(normalizeIndiaPhone(input)).toEqual({ ok: true, value: expected });
  });

  it("preserves the leading-6/7/8/9 Indian mobile range", () => {
    for (const first of ["6", "7", "8", "9"]) {
      expect(normalizeIndiaPhone(`${first}876543210`)).toEqual({
        ok: true,
        value: `+91${first}876543210`,
      });
    }
  });

  it("rejects the non-spec 13-digit 091-doubled-prefix form (only bare10/+91/91/leading-0 are equivalent)", () => {
    expect(normalizeIndiaPhone("091 9876543210")).toEqual({
      ok: false,
      reason: "not-indian-mobile",
    });
  });
});

describe("T-C1: invalid / ambiguous / recycled inputs are rejected fail-closed", () => {
  const REJECT: Array<[string, string]> = [
    ["", "empty"],
    ["   ", "empty"],
    ["+1 234 567 8901", "not-indian-mobile"], // US-style, never canonicalized
    ["1234567890", "not-indian-mobile"], // leading 1 is not an Indian mobile
    ["987654321", "not-indian-mobile"], // 9 digits
    ["98765432101", "not-indian-mobile"], // 11 digits without leading 0
    ["098765432101", "not-indian-mobile"], // 12 digits with leading 0
    ["+9198765432101", "not-indian-mobile"], // 11 national digits
    ["+91987654321", "not-indian-mobile"], // 9 national digits
    ["abc-def-ghij", "invalid-format"],
    ["++919876543210", "invalid-format"],
    ["9+876543210", "invalid-format"],
    ["+91 98765 4321o", "not-indian-mobile"], // the stray letter strips to a 9-digit tail — still rejected
  ];

  it.each(REJECT)("rejects %s (%s)", (input, reason) => {
    const result = normalizeIndiaPhone(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe(reason);
  });

  it("rejects null/undefined input (3VL fail-closed)", () => {
    expect(normalizeIndiaPhone(null)).toEqual({ ok: false, reason: "empty" });
    expect(normalizeIndiaPhone(undefined)).toEqual({ ok: false, reason: "empty" });
  });

  it("T-C1 recycled-number control: a canonical value never reveals WHICH legacy variant it came from — equivalence alone proves no historical ownership", () => {
    // The recycled-number risk: an OTP control on a RE-USED carrier number
    // matches a legacy row's normalized key. Equivalence must not grant
    // any claim authority — that is enforced by the onboard no-legacy-bind
    // lane and the dropped on_customer_profile_created trigger (T-C4).
    // Here we pin the contract the DB index relies on: every variant of
    // the same number yields exactly ONE canonical key.
    const variants = [
      "+919876543210",
      "919876543210",
      "9876543210",
      "09876543210",
      "+91-98765-43210",
    ];
    const keys = new Set(
      variants.map((v) => {
        const r = normalizeIndiaPhone(v);
        if (!r.ok) throw new Error(`unexpected rejection: ${v}`);
        return r.value;
      })
    );
    expect(keys.size).toBe(1);
  });
});

describe("T-C1/J3: legacy lookup variants for scoped phone-keyed reads", () => {
  it("enumerates exactly the canonical digit variants a legacy row may hold", () => {
    expect(legacyLookupVariants("+919876543210").sort()).toEqual(
      ["+919876543210", "9876543210", "09876543210", "919876543210"].sort()
    );
  });

  it("returns no variants for a non-canonical input (no silent fallback)", () => {
    expect(legacyLookupVariants("+1234567890")).toEqual([]);
    expect(legacyLookupVariants("garbage")).toEqual([]);
  });
});
