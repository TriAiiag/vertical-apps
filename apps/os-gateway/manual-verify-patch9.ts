/* eslint-disable no-restricted-syntax, @typescript-eslint/no-require-imports */
import { validateSovereignCommand } from './src/lib/ai/dual-llm-gate';

// Polyfill for crypto.subtle in some test environments
if (!globalThis.crypto || !globalThis.crypto.subtle) {
    globalThis.crypto = require('crypto').webcrypto as any;
}

// Mock Gemini
process.env.GEMINI_API_KEY = "fake-gemini-key-for-tests";

async function runTests() {
    process.env.MASTER_OVERRIDE_KEY = 'test-secret';
    console.log("\n## Report Section 4: Positive Case");
    const pos = await validateSovereignCommand({action:'DELETE_RECORDS',params:{},target:'test'} as any, 'test-secret');
    console.log(JSON.stringify(pos, null, 2));

    console.log("\n## Report Section 5: Negative Case");
    // Suppress console.error so it doesn't mess up our JSON output
    const origError = console.error;
    console.error = () => {};
    // Suppress warn to hide the Gemini fail-closed message
    const origWarn = console.warn;
    console.warn = () => {};
    
    // We mock fetch so that the fallback Gemini request just throws and fails closed
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error("Mocked offline"); };
    
    const neg = await validateSovereignCommand({action:'DELETE_RECORDS',params:{},target:'test'} as any, 'wrong-key');
    console.error = origError;
    console.warn = origWarn;
    globalThis.fetch = origFetch;
    
    console.log(JSON.stringify(neg, null, 2));
}

runTests().catch(console.error);
