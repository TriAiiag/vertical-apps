import { withRetry } from "./ai-utils";

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";

export async function directAnthropicFetch(
    systemPrompt: string,
    userMessage: string,
    modelStr = "claude-3-5-sonnet-20241022",
    temperature = 0.5,
    maxTokens = 1500
): Promise<string> {
    return withRetry(async () => {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-api-key": ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
            },
            body: JSON.stringify({
                model: modelStr,
                max_tokens: maxTokens,
                temperature: temperature,
                system: systemPrompt,
                messages: [{ role: "user", content: userMessage }],
            }),
        });

        if (!res.ok) throw new Error(`Anthropic Raw Fetch Failed: ${res.status}`);
        
        const data = await res.json();
        return data.content?.[0]?.text || "";
    });
}
