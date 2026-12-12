// ====================================================================
// WO-IC-001 FINAL (T4) — W3 shared India E.164 phone normalizer.
// Authority: #145/7196510756 (W3/W4), #145/7198295045.
//
// Single canonical form: '+91' + 10-digit Indian mobile (starts 6-9).
// Equivalence classes accepted (must match SQL th_normalize_phone
// EXACTLY — see 20261201000000_identity_containment_hold.sql):
//   '+919876543210' | '919876543210' | '9876543210' | '09876543210'
//   with arbitrary spaces/hyphens/dots/parentheses mixed in.
// Anything else (wrong length, non-Indian, letters, multiple '+',
// landline-style numbers) is rejected fail-closed — never guessed.
//
// A recycled phone number that merely matches a legacy row NEVER
// proves historical ownership; callers must not auto-bind on it.
// ====================================================================

export type PhoneNormalization =
  | { ok: true; value: string }
  | { ok: false; reason: 'empty' | 'invalid-format' | 'not-indian-mobile' };

const INDIAN_MOBILE_10 = /^[6-9][0-9]{9}$/;

/**
 * Canonical India E.164 normalization for onboarding/OTP and scoped
 * phone-keyed reads/writes. Pure function; no I/O; throws never.
 */
export function normalizeIndiaPhone(
  raw: string | null | undefined
): PhoneNormalization {
  if (raw === null || raw === undefined) return { ok: false, reason: 'empty' };
  const trimmed = String(raw).trim();
  if (trimmed === '') return { ok: false, reason: 'empty' };

  // Keep digits and '+' only (same strip set as the SQL helper).
  const cleaned = trimmed.replace(/[^0-9+]/g, '');
  if (!/^[+]?[0-9]+$/.test(cleaned)) return { ok: false, reason: 'invalid-format' };

  const digits = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;

  if (INDIAN_MOBILE_10.test(digits)) return { ok: true, value: `+91${digits}` };
  if (/^0[6-9][0-9]{9}$/.test(digits))
    return { ok: true, value: `+91${digits.slice(1)}` };
  if (/^91[6-9][0-9]{9}$/.test(digits))
    return { ok: true, value: `+91${digits.slice(2)}` };

  return { ok: false, reason: 'not-indian-mobile' };
}

/**
 * The digit-stored variants a legacy (pre-containment) row may hold for a
 * given canonical value, used for scoped phone-keyed LOOKUPS ONLY.
 * The authoritative uniqueness is enforced DB-side by the partial
 * normalized unique index (idx_farmers_normalized_phone /
 * idx_customers_normalized_phone); a legacy row stored with exotic
 * punctuation will not match any literal variant and the insert/update
 * will fail on the index with 23505, which callers must surface as 409
 * (manual review) — never as absence, and never auto-repaired.
 */
export function legacyLookupVariants(canonical: string): string[] {
  if (!/^\+91[6-9][0-9]{9}$/.test(canonical)) return [];
  const bare = canonical.slice(3);
  return [canonical, bare, `0${bare}`, `91${bare}`];
}
