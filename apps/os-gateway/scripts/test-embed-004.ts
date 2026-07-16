import * as dotenv from 'dotenv';
import * as path from 'path';
import { GoogleGenerativeAI } from '@google/generative-ai';

dotenv.config({ path: path.join(process.cwd(), '.env') });
const key = process.env.GEMINI_API_KEY || '';
const genAI = new GoogleGenerativeAI(key);

async function testModel(modelName: string) {
    console.warn(`Testing ${modelName}...`);
    try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const res = await model.embedContent('Hello world');
        console.warn(`  ✓ Success! Dimensions: ${res.embedding.values.length}`);
        return true;
    } catch (e: any) {
        console.warn(`  ✗ Failed: ${e.message}`);
        return false;
    }
}

async function main() {
    await testModel('text-embedding-004');
    await testModel('models/text-embedding-004');
    
    // Test embedding-2-preview with explicit 768 dim if 004 fails
    try {
        console.warn(`Testing text-embedding-004 via direct fetch...`);
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${key}`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                model: 'models/text-embedding-004',
                content: { parts: [{ text: 'Hello' }] }
            })
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error.message);
        console.warn(`  ✓ Direct fetch success! Dim: ${data.embedding.values.length}`);
    } catch(e:any) {
        console.warn(`  ✗ Direct fetch failed: ${e.message}`);
    }
}
main();
