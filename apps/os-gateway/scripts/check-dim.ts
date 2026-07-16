import * as dotenv from 'dotenv';
import * as path from 'path';
import { GoogleGenerativeAI } from '@google/generative-ai';

dotenv.config({ path: path.join(process.cwd(), '.env') });
dotenv.config({ path: path.join(process.cwd(), 'apps/os-gateway/.env.local') });

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
const model = genAI.getGenerativeModel({ model: 'gemini-embedding-2-preview' });

async function main() {
    const result = await model.embedContent("Hello world");
    console.warn('Dimensions:', result.embedding.values.length);
}

main();
