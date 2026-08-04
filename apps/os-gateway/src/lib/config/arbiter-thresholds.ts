export const ARBITER_THRESHOLDS = {
    MIN_LISTING_CONFIDENCE:   Number(process.env.MIN_LISTING_CONFIDENCE   ?? 85),
    GRADE_A_CONFIDENCE:       Number(process.env.GRADE_A_CONFIDENCE       ?? 92),
    GRADE_A_MAX_AFFECTED_PCT: Number(process.env.GRADE_A_MAX_AFFECTED_PCT ?? 5),
    GRADE_B_CONFIDENCE:       Number(process.env.GRADE_B_CONFIDENCE       ?? 85),
    GRADE_B_MAX_AFFECTED_PCT: Number(process.env.GRADE_B_MAX_AFFECTED_PCT ?? 12),
    GEOCACHE_MIN_CONFIDENCE:  Number(process.env.GEOCACHE_MIN_CONFIDENCE  ?? 0.88),
    VISION_BATCH_GATE:        Number(process.env.VISION_BATCH_GATE        ?? 0.90),
    DISEASE_CONFIDENCE_GATE:  Number(process.env.DISEASE_CONFIDENCE_GATE  ?? 0.85),
} as const;
