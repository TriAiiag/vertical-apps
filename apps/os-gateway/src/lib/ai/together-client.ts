import { withRetry } from "./ai-utils";

const TOGETHER_API_KEY = process.env.TOGETHER_API_KEY || "";

export async function directDeepSeekFetch(
    systemPrompt: string,
    userMessage: string,
    modelStr = "deepseek-ai/DeepSeek-R1",
    temperature = 0.3
): Promise<string> {
    return withRetry(async () => {
        const res = await fetch("https://api.together.xyz/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${TOGETHER_API_KEY}`,
            },
            body: JSON.stringify({
                model: modelStr,
                max_tokens: 2048,
                temperature: temperature,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userMessage }
                ],
            }),
        });

        if (!res.ok) throw new Error(`Together/DeepSeek Fetch Failed: ${res.status}`);
        
        const data = await res.json();
        return data.choices?.[0]?.message?.content || "";
    });
}

export async function directQwenFetch(
    systemPrompt: string,
    userMessage: string,
    modelStr = "Qwen/Qwen2.5-72B-Instruct-Turbo",
    temperature = 0.5
): Promise<string> {
    return withRetry(async () => {
        const res = await fetch("https://api.together.xyz/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${TOGETHER_API_KEY}`,
            },
            body: JSON.stringify({
                model: modelStr,
                max_tokens: 1500,
                temperature: temperature,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userMessage }
                ],
            }),
        });

        if (!res.ok) throw new Error(`Together/Qwen Fetch Failed: ${res.status}`);
        
        const data = await res.json();
        return data.choices?.[0]?.message?.content || "";
    });
}

export async function directZenFetch(
    systemPrompt: string,
    userMessage: string,
    modelStr = "hanzo-ai/zen-12b-instruct",
    temperature = 0.7
): Promise<string> {
    return withRetry(async () => {
        const res = await fetch("https://api.together.xyz/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${TOGETHER_API_KEY}`,
            },
            body: JSON.stringify({
                model: modelStr,
                max_tokens: 1024,
                temperature: temperature,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userMessage }
                ],
            }),
        });

        if (!res.ok) throw new Error(`Together/Zen Fetch Failed: ${res.status}`);
        
        const data = await res.json();
        return data.choices?.[0]?.message?.content || "";
    });
}
