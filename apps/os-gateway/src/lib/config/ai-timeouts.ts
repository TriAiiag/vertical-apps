export const AI_TIMEOUTS = {
    VISION_API_MS:      Number(process.env.VISION_TIMEOUT_MS     ?? 5000),
    GROQ_API_MS:        Number(process.env.GROQ_TIMEOUT_MS       ?? 8000),
    GEMINI_API_MS:      Number(process.env.GEMINI_TIMEOUT_MS     ?? 15000),
    CLAUDE_API_MS:      Number(process.env.CLAUDE_TIMEOUT_MS     ?? 15000),
    BIOCONTROL_API_MS:  Number(process.env.BIOCONTROL_TIMEOUT_MS ?? 5000),
    EMBED_RATE_DELAY_MS:Number(process.env.EMBED_RATE_DELAY_MS   ?? 300),
} as const;
