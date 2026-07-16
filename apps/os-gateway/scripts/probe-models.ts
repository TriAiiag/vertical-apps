import { GoogleGenerativeAI } from '@google/generative-ai';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/os-gateway/.env.local') });

const apiKey = process.env.GEMINI_API_KEY!;

async function probe(version: string) {
    console.warn(`\n--- Probing API version: ${version} ---`);
    const genAI = new GoogleGenerativeAI(apiKey, { apiVersion: version } as any);

    const models = [
        "gemini-1.5-flash",
        "gemini-1.5-flash-latest",
        "text-embedding-004",
        "embedding-001"
    ];

    for (const m of models) {
        try {
            const model = genAI.getGenerativeModel({ model: m });
            if (m.includes('embedding')) {
                const res = await model.embedContent('test');
                console.warn(`✅ ${m}: Success (${res.embedding.values.length}D)`);
            } else {
                const res = await model.generateContent('hi');
                console.warn(`✅ ${m}: Success`);
            }
        } catch (e: any) {
             console.warn(`❌ ${m}: ${e.message || e}`);
        }
    }
}

async function main() {
    await probe('v1beta');
    await probe('v1');
}

main();
