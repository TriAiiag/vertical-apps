import { GoogleGenerativeAI } from '@google/generative-ai';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.local') });

const apiKey = process.env.GEMINI_API_KEY!;
const genAI = new GoogleGenerativeAI(apiKey);

async function testEmbedding() {
    try {
        console.warn('Testing embedding-001...');
        const model = genAI.getGenerativeModel({ model: "embedding-001" });
        const result = await model.embedContent("Hello world");
        console.warn('✅ Success! Dimensions:', result.embedding.values.length);
    } catch (e: any) {
        console.error('❌ Failed:', e.message || e);
    }
}

testEmbedding();
