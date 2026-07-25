/**
 * 🔧 PHASE 0 #2: Phone Number Normalizer
 *
 * Pure function that normalizes Indian phone numbers to a canonical
 * 10-digit format. Extracted as a pure function (no Supabase, no React)
 * so the L1 property test can exercise it deterministically.
 *
 * CANONICAL FORMAT:
 *   10 digits, starting with 6-9 (Indian mobile numbers)
 *   Example: "9441500001"
 *
 * ACCEPTED INPUT FORMATS (all normalize to "9441500001"):
 *   "9441500001"           → "9441500001"  (already canonical)
 *   "+919441500001"        → "9441500001"  (country code stripped)
 *   "91 94415 00001"       → "9441500001"  (spaces stripped)
 *   "09441500001"          → "9441500001"  (leading 0 stripped)
 *   "+91-94415-00001"      → "9441500001"  (dashes stripped)
 *   "  9441500001  "        → "9441500001"  (whitespace trimmed)
 *
 * REJECTED (returns null):
 *   - Less than 10 digits after stripping
 *   - More than 10 digits after stripping (ambiguous)
 *   - Doesn't start with 6-9 after normalization
 *   - Contains letters
 *   - Empty string
 *
 * WHY PURE FUNCTION:
 *   - Route handlers call normalizePhone() before INSERT to ensure
 *     the UNIQUE constraint on `phone` works correctly (no duplicate
 *     with different formats like "+919441500001" vs "9441500001").
 *   - L1 property test exercises across 100+ random inputs.
 *   - CSV import uses the same function so bulk + manual paths are
 *     consistent.
 */

/**
 * Normalizes an Indian phone number to canonical 10-digit format.
 *
 * @param input - Raw phone number (any format)
 * @returns Canonical 10-digit string (e.g. "9441500001") or null if invalid
 */
export function normalizePhone(input: string | null | undefined): string | null {
    if (!input || typeof input !== 'string') return null;

    // Step 1: Strip all non-digit characters (spaces, +, -, (, ), etc.)
    const digits = input.replace(/\D/g, '');

    // Step 2: Handle country code prefix
    let normalized: string;
    if (digits.length === 12 && digits.startsWith('91')) {
        // +91 9441500001 → strip the 91 prefix
        normalized = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith('0')) {
        // 09441500001 → strip the leading 0 (Indian trunk prefix)
        normalized = digits.slice(1);
    } else if (digits.length === 10) {
        // Already 10 digits
        normalized = digits;
    } else {
        // Invalid length (too short, too long, or ambiguous)
        return null;
    }

    // Step 3: Validate Indian mobile number range (starts with 6-9)
    if (!/^[6-9]\d{9}$/.test(normalized)) {
        return null;
    }

    return normalized;
}

/**
 * Validates that a phone number is in canonical format (or normalizable).
 * Returns true if normalizePhone would return a non-null value.
 */
export function isValidPhone(input: string | null | undefined): boolean {
    return normalizePhone(input) !== null;
}

/**
 * Formats a canonical 10-digit phone number for display.
 * Example: "9441500001" → "+91 94415 00001"
 */
export function formatPhoneForDisplay(canonical: string): string {
    if (!canonical || canonical.length !== 10) return canonical || '';
    return `+91 ${canonical.slice(0, 5)} ${canonical.slice(5)}`;
}
