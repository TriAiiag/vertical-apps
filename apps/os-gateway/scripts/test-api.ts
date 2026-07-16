import { GoogleGenerativeAI } from '@google/generative-ai';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.local') });

const apiKey = process.env.GEMINI_API_KEY!;
const genAI = new GoogleGenerativeAI(apiKey);

async function listModels() {
    try {
        console.warn('Testing Gemini API key...');
        // The GoogleGenerativeAI SDK doesn't have a direct "listModels" in the simple version,
        // but we can try to call a basic model.
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
        const result = await model.generateContent("Hi");
        console.warn('✅ Key is valid. Result:', result.response.text());

        console.warn('\nProbing embedding models...');
        const probes = [
            'text-embedding-004',
            'models/text-embedding-004',
            'gemini-embedding-exp-0816',
            'models/gemini-embedding-exp-0816'
        ];

        for (const p of probes) {
            try {
                const em = genAI.getGenerativeModel({ model: p });
                const res = await em.embedContent('test');
                console.warn(`✅ ${p} works! Dimensions:`, res.embedding.values.length);
            } catch (e: any) {
                console.warn(`❌ ${p}:`, e.message || e);
            }
        }
    } catch (e: any) {
        console.error('❌ Failed to test key:', e.message || e);
    }
}

listModels();
