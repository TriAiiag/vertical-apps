/**
 * Model Configuration Registry (model-config.ts)
 * Centralises all active LLM model names and configurations across JayeoneOS.
 * Reads dynamically from environment variables, falling back to safe defaults.
 */

export const MODEL_CONFIG = {
    // Gemini (Google) Configurations
    GEMINI_PRIMARY: process.env.GEMINI_PRIMARY_MODEL || "gemini-2.5-flash",
    GEMINI_SECONDARY: process.env.GEMINI_SECONDARY_MODEL || "gemini-2.5-pro",

    // Anthropic (Claude) Configurations
    CLAUDE_PRIMARY: process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-20241022",
    CLAUDE_FAST: process.env.ANTHROPIC_FAST_MODEL || "claude-3-haiku-20240307",

    // DeepSeek Configurations
    DEEPSEEK_PRIMARY: process.env.DEEPSEEK_MODEL || "deepseek-chat",
    DEEPSEEK_REASONING: process.env.DEEPSEEK_REASONING_MODEL || "deepseek-reasoner",

    // Groq Configurations
    GROQ_LLAMA: process.env.GROQ_LLAMA_MODEL || "llama-3.3-70b-versatile",
    GROQ_MIXTRAL: process.env.GROQ_MIXTRAL_MODEL || "mixtral-8x7b-32768",

    // Local / Rural Edge Configurations (2G Fallbacks)
    LOCAL_STUDENT: process.env.LOCAL_STUDENT_MODEL || "jayeoneos-student-v1",
    TFLITE_PATH: process.env.TFLITE_MODEL_PATH || "/models/jayeoneos-student-q4.tflite"
};
