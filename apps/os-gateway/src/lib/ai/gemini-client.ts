import { GoogleGenerativeAI } from "@google/generative-ai";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
export const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

export async function directGeminiFetch(systemPrompt: string, messages: { role: string; content: string }[]): Promise<any> {
    try {
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
        const chat = model.startChat({
            history: messages.slice(0, -1).map(m => ({
                role: m.role === "user" ? "user" : "model",
                parts: [{ text: m.content }]
            })),
            generationConfig: {
                maxOutputTokens: 2000,
            },
        });

        const latestMessage = messages[messages.length - 1].content;
        const result = await chat.sendMessage(latestMessage);
        const response = await result.response;
        
        return {
            candidates: [
                {
                    content: {
                        parts: [
                            { text: response.text() }
                        ]
                    }
                }
            ]
        };
    } catch (error: any) {
        console.error("[Direct Gemini Fetch Error]", error);
        throw error;
    }
}
