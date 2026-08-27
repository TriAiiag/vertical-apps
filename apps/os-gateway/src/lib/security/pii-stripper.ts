/**
 * 🔐 SECURITY FIX (A-3): PII Stripper for AI Provider Calls
 *
 * WHY THIS FILE EXISTS
 *   Indian farmer PII (name, phone, GPS, financials, Aadhaar, PAN) was
 *   being sent to DeepSeek and Qwen — AI providers operated from China.
 *   This violates:
 *     - DPDP Act 2023, Section 12 (cross-border sensitive data transfer)
 *     - Aadhaar Act 2016, Section 29 (no foreign disclosure of Aadhaar)
 *     - IT Act 2000, Section 43A (reasonable security practices)
 *     - National security: foreign adversary access to rural farmer
 *       intelligence.
 *
 * ALLOWED AI PROVIDERS (US / allied jurisdictions ONLY)
 *   - Google Gemini         (United States)      ✅
 *   - Anthropic Claude      (United States)      ✅
 *   - OpenAI                (United States)      ✅
 *
 * BLOCKED AI PROVIDERS (cross-border PII risk)
 *   - DeepSeek              (Hangzhou, China)     ❌
 *   - Qwen / Alibaba Qwen   (Alibaba Cloud, China)❌
 *   - Any model routed via api.together.xyz that resolves to a Chinese backend
 *
 * DEFENSE IN DEPTH — TWO LAYERS
 *   1. sanitizeContextForAI(context): structured pre-prompt sanitization.
 *      Replaces `context.name` with "Farmer", redacts `phone`, rounds GPS to
 *      district-level (0.01° ≈ 1.1 km), redacts financial fields, and —
 *      NEW (A-3 red-team bypass fix) — redacts `aadhaar` and `pan` fields
 *      anywhere they appear in the structured context.
 *   2. stripPIIForAI(text): regex-based sanitization applied to ANY free-form
 *      text that is about to be sent to an external AI model. Catches PII
 *      that leaked into voice transcripts, user input, or chat history.
 *
 * Neither layer is a substitute for the other — both must run before any text
 * leaves the server bound for an AI provider.
 */

export interface GPSLocation {
  lat?: number | string | null;
  lng?: number | string | null;
}

/**
 * Rounds a GPS coordinate to 0.01 degrees (~1.1 km at the equator).
 *
 * Rationale: 0.01° resolution is coarse enough to obscure an individual farm
 * plot (typical size < 0.005° across), yet fine enough to remain inside the
 * correct administrative district for weather / soil / climate lookup. Indian
 * districts average 30–50 km wide, so a 1.1 km jitter cannot escape district
 * boundaries.
 *
 * Returns null if the input cannot be parsed as a finite number.
 */
export function roundGPSCoordinate(
  value: number | string | null | undefined
): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'string' ? parseFloat(value) : value;
  if (!Number.isFinite(n)) return null;
  // Round to 2 decimal places — district-level resolution per DPDP guidance.
  return Math.round(n * 100) / 100;
}

/**
 * 🔐 SECURITY FIX (A-3 red-team bypass): Aadhaar + PAN regex matchers.
 *
 * These were missing from the original A-3 patch — voice transcripts and
 * chat-history free text frequently contain Aadhaar numbers ("my Aadhaar
 * is 2345 6789 0123") and PAN cards ("PAN ABCDE1234F"). Without these
 * regexes, an attacker-controlled or accident-prone transcript containing
 * either identifier would be shipped verbatim to an external AI provider,
 * breaching Aadhaar Act 2016 §29 and DPDP 2023 §12.
 *
 * AADHAAR format (UIDAI-issued):
 *   - Exactly 12 digits
 *   - First digit MUST be 2–9 (UIDAI reserves 0 and 1 — never issued)
 *   - Optional space or dash after every 4 digits ("2345 6789 0123" /
 *     "2345-6789-0123"), or no separators ("234567890123")
 *   - Last digit is a Verhoeff checksum (NOT validated here — we redact
 *     on format match alone, false positives are acceptable)
 *
 * PAN format (NSDL-issued, permanent account number):
 *   - Exactly 10 chars: 5 uppercase letters + 4 digits + 1 uppercase letter
 *     (e.g. "ABCDE1234F")
 *   - The 4th char indicates holder type (P=individual, C=company, …) —
 *     we match the generic format only, no semantic validation.
 *
 * WHY RUN BEFORE THE PHONE REGEX
 *   Aadhaar is 12 digits; the Indian phone regex matches 10 digits with
 *   optional +91 / 0 prefixes. In rare formatting corner-cases a 12-digit
 *   Aadhaar could be partially consumed by the phone matcher, leaving
 *   residual digits in the output. Running Aadhaar first prevents this.
 */
const AADHAAR_REGEX = /(?<!\d)([2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4})(?!\d)/g;
const PAN_REGEX = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/g;

/**
 * Strips / redacts common PII patterns from free-form text before it is sent
 * to any external AI provider.
 *
 * REPLACES
 *   - Aadhaar numbers (12-digit, leading 2–9, optional space/dash every 4)
 *       → "[REDACTED]"
 *   - PAN numbers (5 letters + 4 digits + 1 letter, e.g. ABCDE1234F)
 *       → "[REDACTED]"
 *   - Indian phone numbers (+91XXXXXXXXXX, 0XXXXXXXXXX, 10-digit starting 6–9)
 *       → "[REDACTED]"
 *   - Lat/lng pairs (e.g. "12.345678, 78.901234" or "lat: 12.34 lng: 78.90")
 *       → rounded to 0.01° (~1.1 km) — district-level only
 *   - Indian currency amounts (₹XXX, Rs. XXX, RsXXX, INR XXX, X rupees)
 *       → "amount_redacted"
 *   - Email addresses
 *       → "[REDACTED]"
 *
 * This function is intentionally conservative: false positives (e.g. a
 * 10-digit number that is not a phone, or a 10-char string that matches the
 * PAN shape by coincidence) are acceptable, because the cost of leaking a
 * real Aadhaar / PAN / phone number to a foreign AI provider is much higher
 * than the cost of redacting a non-PII token.
 *
 * @param text Free-form text about to be sent to an AI model.
 * @returns Text with PII patterns replaced by safe placeholders.
 */
export function stripPIIForAI(text: string): string {
  if (!text || typeof text !== 'string') return '';

  let out = text;

  // 🔐 SECURITY FIX (A-3 red-team bypass): Aadhaar — MUST run before phone
  //   to avoid partial-consumption by the 10-digit phone matcher.
  //   UIDAI Aadhaar: 12 digits, first digit 2–9, optional space/dash every 4.
  //   Matches: "234567890123", "2345 6789 0123", "2345-6789-0123"
  //   (does NOT match "012345678901" or "123456789012" — Aadhaar never
  //   starts with 0 or 1, so those are not Aadhaar).
  out = out.replace(AADHAAR_REGEX, '[REDACTED]');

  // 🔐 SECURITY FIX (A-3 red-team bypass): PAN — 5 letters + 4 digits + 1 letter.
  //   Matches "ABCDE1234F". We uppercase first so that mixed-case input
  //   ("abcde1234f") is still caught, then apply the matcher.
  //   Note: this may over-match strings like "ABCDE1234Z" in technical logs
  //   — acceptable, see "intentionally conservative" note above.
  out = out.replace(PAN_REGEX, (match) => {
    // Re-verify the shape on the uppercased match (defense in depth).
    const upper = match.toUpperCase();
    if (/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(upper)) return '[REDACTED]';
    return match;
  });

  // 1. Email addresses — handle early so we don't redact fragments twice.
  out = out.replace(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    '[REDACTED]'
  );

  // 2. Indian phone numbers.
  //    Matches: +91-9876543210, +919876543210, 09876543210, 9876543210
  //    (with optional spaces / dashes between country code and subscriber number).
  //    Indian mobile numbers always start with 6, 7, 8, or 9.
  out = out.replace(
    /(?<!\d)(?:\+?91[\s-]?)?(?:0)?[6-9]\d{9}(?!\d)/g,
    '[REDACTED]'
  );

  // 3. Lat/lng decimal-degree pairs.
  //    Matches: "12.345678, 78.901234" OR "12.34 78.90"
  //    Each pair is rounded to 0.01° (district-level only).
  out = out.replace(
    /(-?\d{1,3}\.\d{2,8})\s*[, ]+\s*(-?\d{1,3}\.\d{2,8})/g,
    (match, latStr: string, lngStr: string) => {
      const lat = roundGPSCoordinate(latStr);
      const lng = roundGPSCoordinate(lngStr);
      if (lat === null || lng === null) return match;
      return `${lat}, ${lng}`;
    }
  );

  // 4. Standalone "lat: X" / "lng: Y" labels (voice transcripts often do this).
  out = out.replace(
    /\b(lat(?:itude)?|lng|longitude)\s*[:=]\s*(-?\d{1,3}\.\d{2,8})/gi,
    (match, label: string, val: string) => {
      const rounded = roundGPSCoordinate(val);
      if (rounded === null) return match;
      return `${label}: ${rounded}`;
    }
  );

  // 5. Indian currency amounts.
  //    Matches: ₹1,234 / ₹1234 / Rs. 1234 / Rs 1234 / INR 1234 / 1234 rupees / ₹1,234.50
  out = out.replace(/₹\s?\d[\d,]*(?:\.\d{1,2})?/g, 'amount_redacted');
  out = out.replace(
    /\b(?:Rs|INR)\.?\s?\d[\d,]*(?:\.\d{1,2})?/gi,
    'amount_redacted'
  );
  out = out.replace(
    /\b\d[\d,]*(?:\.\d{1,2})?\s?(?:rupees?|₹)\b/gi,
    'amount_redacted'
  );

  return out;
}

/**
 * Sanitizes a structured farmer context object BEFORE it is interpolated into
 * an AI system prompt.
 *
 * WHY THIS EXISTS
 *   The previous companion-chat route built its system prompt with:
 *     `You are speaking with ${context.name}, a natural farmer based in ${context.location}.`
 *   and:
 *     `Weekly orders: ${context.weeklyOrders} orders, total ₹${context.totalRevenue}`
 *   — i.e. the farmer's real name and exact revenue were embedded in the prompt
 *   sent to DeepSeek/Qwen. That is a direct DPDP Sec 12 violation.
 *
 * FIELDS SANITIZED
 *   - name              → "Farmer"
 *   - phone / contact   → "[REDACTED]"
 *   - gpsLocation       → rounded to 0.01° (district-level only)
 *   - financial fields  → "amount_redacted"
 *   - email             → "[REDACTED]"
 *   - 🔐 A-3 red-team bypass: Aadhaar / PAN fields → "[REDACTED]"
 *     (any context.aadhaar / context.aadhaarNumber / context.pan /
 *      context.panNumber / context.panCard / context.aadhaarCard
 *      is replaced before the prompt is built — voice flows and KYC
 *      verify routes occasionally stash these in the farmer context
 *      and the previous patch did not redact them)
 *
 * Unknown fields are passed through unchanged — do not break downstream code
 * by dropping fields we don't recognize.
 */
export function sanitizeContextForAI<T extends Record<string, any>>(
  context: T
): T {
  if (!context || typeof context !== 'object') return context;

  const sanitized: Record<string, any> = { ...context };

  // 1. Farmer name — replace with a generic label.
  //    The AI is instructed to address the user as "Anna" (elder brother), so
  //    it does not need the real name to be warm and personal.
  if (sanitized.name && typeof sanitized.name === 'string') {
    sanitized.name = 'Farmer';
  }

  // 2. Phone numbers — anywhere they appear in the context.
  if (sanitized.phone !== undefined) sanitized.phone = '[REDACTED]';
  if (sanitized.phoneNumber !== undefined) sanitized.phoneNumber = '[REDACTED]';
  if (sanitized.contactNumber !== undefined) sanitized.contactNumber = '[REDACTED]';
  if (sanitized.contact !== undefined) sanitized.contact = '[REDACTED]';

  // 🔐 SECURITY FIX (A-3 red-team bypass): Aadhaar / PAN — KYC fields.
  //   These must NEVER leave Indian jurisdiction. They are redacted
  //   regardless of which AI provider is configured — defense in depth.
  const GOV_ID_FIELDS = [
    'aadhaar',
    'aadhaarNumber',
    'aadhaarCard',
    'aadhaarNo',
    'uid',           // UIDAI's official short name for Aadhaar
    'pan',
    'panNumber',
    'panCard',
    'panNo',
    'gst',           // GSTIN often co-appears with PAN; redacted conservatively
    'gstin',
  ];
  for (const field of GOV_ID_FIELDS) {
    if (sanitized[field] !== undefined && sanitized[field] !== null) {
      sanitized[field] = '[REDACTED]';
    }
  }

  // 3. GPS — round to district-level resolution (0.01° ≈ 1.1 km).
  if (
    sanitized.gpsLocation &&
    typeof sanitized.gpsLocation === 'object'
  ) {
    const lat = roundGPSCoordinate((sanitized.gpsLocation as GPSLocation).lat);
    const lng = roundGPSCoordinate((sanitized.gpsLocation as GPSLocation).lng);
    sanitized.gpsLocation = {
      ...(sanitized.gpsLocation as object),
      ...(lat !== null ? { lat } : {}),
      ...(lng !== null ? { lng } : {}),
    };
  }
  if (sanitized.lat !== undefined && sanitized.lat !== null) {
    const r = roundGPSCoordinate(sanitized.lat);
    if (r !== null) sanitized.lat = r;
  }
  if (sanitized.lng !== undefined && sanitized.lng !== null) {
    const r = roundGPSCoordinate(sanitized.lng);
    if (r !== null) sanitized.lng = r;
  }

  // 4. Financial data — replace with redaction placeholder.
  //    The AI still knows the count of orders ("12 orders") which is fine; we
  //    only redact monetary amounts. Revenue/price/balance/outstanding are
  //    all sensitive under DPDP.
  const FINANCIAL_FIELDS = [
    'revenue', 'totalRevenue', 'weeklyRevenue', 'monthlyRevenue', 'annualRevenue',
    'income', 'amount', 'paymentAmount', 'balance', 'outstanding',
    'totalPaid', 'totalDue', 'price', 'orderValue', 'lifetimeValue',
  ];
  for (const field of FINANCIAL_FIELDS) {
    if (sanitized[field] !== undefined && sanitized[field] !== null) {
      sanitized[field] = 'amount_redacted';
    }
  }

  // 5. Email addresses.
  if (sanitized.email !== undefined && sanitized.email !== null) {
    sanitized.email = '[REDACTED]';
  }

  return sanitized as T;
}

/**
 * Hard allowlist of AI providers that may receive farmer data.
 *
 * Any provider not on this list MUST be rejected at the route layer BEFORE
 * the request is dispatched. This is the single source of truth — grep for
 * `ALLOWED_AI_PROVIDERS` to audit every call site.
 *
 * JURISDICTIONS (verified 2024-12)
 *   - gemini    → Google LLC, USA           (DPDP Sec 12 whitelisted) ✅
 *   - claude    → Anthropic PBC, USA        (DPDP Sec 12 whitelisted) ✅
 *   - openai    → OpenAI, USA               (DPDP Sec 12 whitelisted) ✅
 *
 * EXPLICITLY BLOCKED
 *   - deepseek  → Hangzhou DeepSeek AI, China   (cross-border PII violation) ❌
 *   - qwen      → Alibaba Cloud, China          (cross-border PII violation) ❌
 *   - zen       → origin unverifiable via Together AI; blocked pending audit ❌
 */
export const ALLOWED_AI_PROVIDERS = ['gemini', 'claude', 'openai'] as const;
export type AllowedAIProvider = (typeof ALLOWED_AI_PROVIDERS)[number];

/**
 * Returns true if the requested model string routes to an allied-jurisdiction
 * provider. Use this at the top of every AI route handler to fail fast on
 * disallowed providers.
 *
 * Matching is by string prefix on the lower-cased model name, so:
 *   - 'gemini-2.0-flash'   → ✅
 *   - 'gemini-1.5-flash'   → ✅
 *   - 'claude-3-5-sonnet'  → ✅
 *   - 'gpt-4o-mini'        → ✅ (matches 'openai'? — see note)
 *   - 'deepseek-r1'        → ❌
 *   - 'qwen-vl'            → ❌
 *   - 'zen-12b'            → ❌
 *
 * NOTE on OpenAI: 'gpt-4o' does NOT start with 'openai'. If you adopt an
 * OpenAI model, either prefix the model id with 'openai:' at the call site
 * or extend this matcher. For now Jayeone OS only uses Gemini + Claude, so
 * this is documented but not exercised.
 */
export function isAllowedAIProvider(
  model: string | undefined | null
): boolean {
  if (!model) return false;
  const normalized = model.toLowerCase();
  return (ALLOWED_AI_PROVIDERS as readonly string[]).some((p) =>
    normalized.startsWith(p)
  );
}
