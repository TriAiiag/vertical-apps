import { withRetry } from "./ai-utils";

const GROQ_API_KEY = process.env.GROQ_API_KEY || "";

export async function callGroqWhisper(audioBlob: Blob, expectedLanguage?: string): Promise<{ success: boolean; text?: string; language?: string; confidence?: number; error?: string }> {
  try {
    if (!GROQ_API_KEY) throw new Error("Missing GROQ_API_KEY");

    const groqFormData = new FormData();
    groqFormData.append('file', audioBlob, 'audio.mp3');
    groqFormData.append('model', 'whisper-large-v3');
    
    if (expectedLanguage) groqFormData.append('language', expectedLanguage);
    groqFormData.append('response_format', 'verbose_json');

    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${GROQ_API_KEY}` },
      body: groqFormData
    });

    if (!response.ok) {
        const err = await response.text();
        throw new Error(err);
    }

    const data = await response.json();
    return {
        success: true,
        text: data.text,
        language: data.language,
        confidence: data.language_probability
    };
  } catch (error: any) {
    console.error("[Groq Whisper Failed]", error);
    return { success: false, error: error.message };
  }
}

export async function directGroqFetch(
    systemPrompt: string,
    userMessage: string,
    modelStr = "llama-3.3-70b-versatile",
    temperature = 0.1,
    maxTokens = 1024
): Promise<string> {
    return withRetry(async () => {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${GROQ_API_KEY}`,
            },
            body: JSON.stringify({
                model: modelStr,
                max_tokens: maxTokens,
                temperature: temperature,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userMessage }
                ],
            }),
        });

        if (!res.ok) throw new Error(`Groq Raw Fetch Failed: ${res.status}`);
        
        const data = await res.json();
        return data.choices?.[0]?.message?.content || "";
    });
}
