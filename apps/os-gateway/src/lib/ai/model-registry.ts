export interface TextPayload {
    prompt: string;
    systemPrompt?: string;
    temperature?: number;
    maxTokens?: number;
    [key: string]: any;
}

export interface TextModel {
    id: string;
    tier: number; // 0 = fast/cheap, 1 = powerful/expensive
    canHandle(payload: TextPayload): boolean;
    call(payload: TextPayload): Promise<string>;
}

export class ModelRegistry {
    private static models: Map<string, TextModel> = new Map();

    static register(model: TextModel) {
        this.models.set(model.id, model);
    }

    static get(id: string): TextModel {
        const model = this.models.get(id);
        if (!model) throw new Error(`Model ${id} not found in registry.`);
        return model;
    }

    static async callByTier(tier: number, payload: TextPayload): Promise<string> {
        const models = Array.from(this.models.values())
            .filter(m => m.tier === tier && m.canHandle(payload))
            .sort(() => Math.random() - 0.5); // Basic load balancing

        if (models.length === 0) {
            if (tier === 0) {
                console.warn(`[ModelRegistry] No Tier 0 models found. Escalating to Tier 1.`);
                return this.callByTier(1, payload);
            }
            throw new Error(`No models available for tier ${tier}`);
        }

        let lastError: any;
        for (const model of models) {
            try {
                return await model.call(payload);
            } catch (err) {
                console.warn(`[ModelRegistry] Model ${model.id} failed, trying next...`, err);
                lastError = err;
            }
        }

        // If all models in tier fail, try next tier up
        if (tier === 0) {
            return this.callByTier(1, payload);
        }

        throw lastError;
    }
}
