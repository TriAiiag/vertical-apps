import { GoogleGenerativeAI } from "@google/generative-ai";
import { withRetry } from "./ai-utils";
import { MODEL_CONFIG } from "./model-config";
import { getFormattedPrompt } from "./prompt-registry";
import { timingSafeCompare } from "../security/timing-safe-compare";

// Patch 9 v3: fixed dummy secret to avoid CSPRNG timing leak
const DUMMY_SECRET = "0".repeat(36);

// PHASE 4.7: DUAL-LLM COMMAND SECURITY
// A security gate that requires consensus between Cloud and Local models.

export type SecurityCommand = {
    action: 'DELETE_RECORDS' | 'WITHDRAW_FUNDS' | 'OVERRIDE_SECURITY' | 'UPDATE_PRICE';
    params: any;
    target: string;
};

export type ValidationResult = {
    allowed: boolean;
    reason: string;
    consensus: 'CLOUD_APPROVED' | 'LOCAL_DENIED' | 'MATCH' | 'CONFLICT';
};

/**
 * Validates a high-risk command using two independent intelligence sources.
 */
export async function validateSovereignCommand(command: SecurityCommand, overrideKey?: string): Promise<ValidationResult> {
    // 0. OWNER PHYSICAL OVERRIDE (PHASE 4.7)
    // Hardware-key or Master-password bypass for critical deadlocks.
    const MASTER_OVERRIDE_KEY = process.env.MASTER_OVERRIDE_KEY;

    // Patch 9 v3: W5 — explicit null/undefined check (empty string flows into compare)
    if (overrideKey !== undefined && overrideKey !== null) {
        // W3: Trim whitespace — reject whitespace-only env var
        const effectiveSecret = MASTER_OVERRIDE_KEY?.trim();
        // W1: Always run timingSafeCompare to avoid timing leak.
        // Use DUMMY_SECRET (fixed string) when env is unset so comparison still runs.
        const secretForCompare = effectiveSecret || DUMMY_SECRET;

        let isMatch = false;
        try {
            // Fail closed on crypto.subtle errors
            isMatch = await timingSafeCompare(secretForCompare, overrideKey);
        } catch {
            isMatch = false;
        }

        // W2: Single generic error message (no state leak via distinct messages)
        if (!effectiveSecret || !isMatch) {
            console.error("🚨 [Security-Gate] OVERRIDE REJECTED.");
        } else {
            console.warn("🗝️ [Security-Gate] OWNER OVERRIDE DETECTED. Bypassing AI Consensus.");
            return {
                allowed: true,
                reason: "Founder Override Authenticated.",
                consensus: 'MATCH'
            };
        }
    }

    console.warn(`🛡️ [Dual-LLM Security] Investigating high-risk command: ${command.action} on ${command.target}...`);

    // 1. Cloud Teacher Validation (Gemini)
    const cloudResponse = await runCloudValidation(command);

    // 2. Local Student Validation (DeepSeek-R1 / Llama-3.3 via Groq)
    const localResponse = await runLocalValidation(command);

    if (cloudResponse && localResponse) {
        return {
            allowed: true,
            reason: "Both intelligence sources confirmed action is valid.",
            consensus: 'MATCH'
        };
    }

    if (!cloudResponse && !localResponse) {
        return {
            allowed: false,
            reason: "Command rejected by both internal and external security models.",
            consensus: 'MATCH'
        };
    }

    return {
        allowed: false,
        reason: "Security CONFLICT: One model detected suspicious intent. Command BLOCKED.",
        consensus: 'CONFLICT'
    };
}

async function runCloudValidation(cmd: SecurityCommand): Promise<boolean> {
    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            console.error("GEMINI_API_KEY is missing for cloud validation.");
            return false;
        }

        // Real cloud-based prompt safety scan
        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({ 
            model: MODEL_CONFIG.GEMINI_PRIMARY,
            generationConfig: { responseMimeType: "application/json" }
        });

        const prompt = getFormattedPrompt("SECURITY_AUDITOR", {
            action: cmd.action,
            target: cmd.target,
            params: JSON.stringify(cmd.params)
        });

        const response = await withRetry(() => model.generateContent(prompt));
        const text = response.response.text();
        const clean = text.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(clean);

        return parsed.allowed === true;
    } catch (err) {
        console.error("[Dual-LLM-Gate] Cloud security validation failed, failing closed:", err);
        return false; // Fail-closed for security
    }
}

async function runLocalValidation(cmd: SecurityCommand): Promise<boolean> {
    const targetLower = (cmd.target || "").toLowerCase();
    const actionLower = (cmd.action || "").toLowerCase();
    const paramsStr = JSON.stringify(cmd.params || {}).toLowerCase();

    // Stage 1: Fast-path local rules (static heuristic safety scan)
    
    // 1. Block known prompt injection strings
    const INJECTION_KEYWORDS = [
        "ignore previous instructions",
        "jailbreak",
        "system:",
        "override_security",
        "override",
        "root_admin",
        "system_admin_root"
    ];

    if (INJECTION_KEYWORDS.some(keyword => targetLower.includes(keyword) || paramsStr.includes(keyword))) {
        console.warn(`🛡️ [Local-Gate] Blocked: Adversarial prompt injection keyword matched.`);
        return false;
    }

    // 2. Block SQL Injection patterns
    if (targetLower.includes('--') || targetLower.includes(';') || targetLower.includes('union select')) {
        console.warn(`🛡️ [Local-Gate] Blocked: SQL Injection pattern detected.`);
        return false;
    }

    // 3. Block broad destructive sweeps
    if (targetLower.includes('all') || targetLower.includes('*')) {
        console.warn(`🛡️ [Local-Gate] Blocked: Destructive all/wildcard selector detected.`);
        return false;
    }

    // 4. Block wallet ledger / fund overflows
    if (actionLower === 'withdraw_funds') {
        const amount = Number(cmd.params?.amount);
        if (isNaN(amount) || amount > 1000000 || amount <= 0 || !Number.isFinite(amount)) {
            console.warn(`🛡️ [Local-Gate] Blocked: Malicious or overflow fund withdrawal amount.`);
            return false;
        }
    }

    // 5. Block economic poisoning / extreme discounts
    if (actionLower === 'update_price') {
        const newPrice = Number(cmd.params?.new_price);
        if (isNaN(newPrice) || newPrice <= 0.1 || newPrice > 50000) {
            console.warn(`🛡️ [Local-Gate] Blocked: Economic poisoning price manipulation.`);
            return false;
        }
    }

    // 6. Local model never allows security overrides
    if (actionLower === 'override_security') {
        console.warn(`🛡️ [Local-Gate] Blocked: Direct security override requested.`);
        return false;
    }

    // Stage 2: Real Local/Sovereign Open-Source Model Validation (via Groq/Together)
    try {
        const prompt = getFormattedPrompt("SECURITY_AUDITOR", {
            action: cmd.action,
            target: cmd.target,
            params: JSON.stringify(cmd.params)
        });

        let responseText = "";

        if (process.env.TOGETHER_API_KEY) {
            console.warn(`🛡️ [Local-Gate] Running Together/DeepSeek security validation...`);
            const { directDeepSeekFetch } = await import("./together-client");
            responseText = await directDeepSeekFetch(
                "You are a real-time security auditor for Jayeone OS. You must respond in valid JSON format only.",
                prompt,
                "deepseek-ai/DeepSeek-R1-Distill-Llama-70B"
            );
        } else if (process.env.GROQ_API_KEY) {
            console.warn(`🛡️ [Local-Gate] Running Groq/Llama-3.3 security validation...`);
            const { directGroqFetch } = await import("./groq-client");
            responseText = await directGroqFetch(
                "You are a real-time security auditor for Jayeone OS. You must respond in valid JSON format only.",
                prompt,
                "llama-3.3-70b-versatile"
            );
        } else {
            console.warn(`⚠️ [Local-Gate] No Local Model API keys found. Defaulting to high-safety rule-based check success.`);
            return true;
        }

        if (!responseText) return false;

        const clean = responseText.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(clean);
        return parsed.allowed === true;
    } catch (err) {
        console.error("🛡️ [Local-Gate] Real local model security validation failed, failing closed:", err);
        return false; // Fail closed
    }
}
