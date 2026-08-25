import { TextModel, TextPayload, ModelRegistry } from "./model-registry";
import { directAnthropicFetch, directGroqFetch } from "./ai-clients";

export class AnthropicModel implements TextModel {
    constructor(public id: string = "claude-3-5-sonnet-20241022", public tier: number = 1) {}
    canHandle(payload: TextPayload): boolean {
        return true; // Anthropic models are general purpose
    }
    async call(payload: TextPayload): Promise<string> {
        return await directAnthropicFetch(payload.systemPrompt || "", payload.prompt, this.id, payload.temperature, payload.maxTokens);
    }
}

export class GroqModel implements TextModel {
    constructor(public id: string = "llama-3.3-70b-versatile", public tier: number = 0) {}
    canHandle(payload: TextPayload): boolean {
        return payload.prompt.length < 8000; // Groq is fast but has smaller context limits in practice for this tier
    }
    async call(payload: TextPayload): Promise<string> {
        return await directGroqFetch(payload.systemPrompt || "", payload.prompt, this.id, payload.temperature, payload.maxTokens);
    }
}

export class TogetherModel implements TextModel {
    constructor(
        public id: string, 
        public tier: number,
        private fetchFn: (sys: string, usr: string, model: string, temp?: number) => Promise<string>
    ) {}
    canHandle(payload: TextPayload): boolean {
        return true;
    }
    async call(payload: TextPayload): Promise<string> {
        return await this.fetchFn(payload.systemPrompt || "", payload.prompt, this.id, payload.temperature);
    }
}

// Register default instances (Allied jurisdictions only)
ModelRegistry.register(new AnthropicModel("claude-3-5-sonnet-20241022", 1));
ModelRegistry.register(new AnthropicModel("claude-3-haiku-20240307", 0));
ModelRegistry.register(new GroqModel("llama-3.3-70b-versatile", 0));

