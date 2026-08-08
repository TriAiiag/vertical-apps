// UNIT STANDARD: All thresholds are 0.0–1.0 floats.
// 0.85 = 85% confidence. DO NOT use integer percentages (85, 92) anywhere in this codebase.

function validateThresholds(t: Record<string, number>): void {
    for (const [key, val] of Object.entries(t)) {
        if (key.endsWith('_PCT')) continue; // PCT fields are 0-100 percent of area
        // Guard against NaN: Number('abc') === NaN, and NaN < 0 || NaN > 1 is FALSE in JS.
        // Without this check, a bad env var silently disables ALL threshold gates.
        if (isNaN(val)) {
            throw new Error(`[ARBITER_THRESHOLDS] ${key} is not a valid number. Got: ${process.env[key]}`);
        }
        if (val < 0 || val > 1) {
            throw new Error(`[ARBITER_THRESHOLDS] ${key}=${val} is out of 0-1 range. Use a float between 0 and 1 (e.g. 0.85 not 85).`);
        }
    }
}

export const ARBITER_THRESHOLDS = (() => {
    const t = {
        MIN_LISTING_CONFIDENCE:   Number(process.env.MIN_LISTING_CONFIDENCE   ?? 0.85),
        GRADE_A_CONFIDENCE:       Number(process.env.GRADE_A_CONFIDENCE       ?? 0.92),
        GRADE_A_MAX_AFFECTED_PCT: Number(process.env.GRADE_A_MAX_AFFECTED_PCT ?? 5),    // area percent 0-100
        GRADE_B_CONFIDENCE:       Number(process.env.GRADE_B_CONFIDENCE       ?? 0.85),
        GRADE_B_MAX_AFFECTED_PCT: Number(process.env.GRADE_B_MAX_AFFECTED_PCT ?? 12),   // area percent 0-100
        GEOCACHE_MIN_CONFIDENCE:  Number(process.env.GEOCACHE_MIN_CONFIDENCE  ?? 0.88),
        VISION_BATCH_GATE:        Number(process.env.VISION_BATCH_GATE        ?? 0.90),
        DISEASE_CONFIDENCE_GATE:  Number(process.env.DISEASE_CONFIDENCE_GATE  ?? 0.85),
    } as const;
    validateThresholds(t as unknown as Record<string, number>);
    return t;
})();
