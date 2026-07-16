import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.local') });

const apiKey = process.env.GEMINI_API_KEY!;

async function listModels() {
    try {
        console.warn('Listing models via REST API...');
        const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
        const res = await fetch(url);
        const data = await res.json();
        
        if (data.models) {
            console.warn('Available Models:');
            data.models.forEach((m: any) => {
                console.warn(`- ${m.name} (Methods: ${m.supportedGenerationMethods.join(', ')})`);
            });
        } else {
            console.warn('No models found or error:', data);
        }
    } catch (e: any) {
        console.error('Error fetching models:', e.message || e);
    }
}

listModels();
