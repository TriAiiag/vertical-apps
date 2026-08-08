import { NextRequest, NextResponse } from 'next/server';
import knowledge from '../../ambassador/knowledge.json';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from "@/lib/security/ip-utils";
import { requireFarmerSession } from "@/lib/security/route-guards";

export async function POST(req: Request) {
    const authResult = await requireFarmerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    try {
        const ip = getClientIP(req as any);
        const isLimited = await checkRateLimit(ip, 'ambassador', 15, 60 * 1000);
        if (isLimited) {
            return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
        }

        const { message } = await (req as NextRequest).json();

        // 1. SIMPLE SEARCH (The 'Fast RAG' Simulation)
        // In a full production build, this would use Supabase pgvector. 
        // Here we use a keyword-relevance scan against our knowledge.json bundle.
        const keywords = message.toLowerCase().split(' ');
        const relevantChunks = knowledge.knowledge_chunks.filter(chunk => {
            const matchText = (chunk.title + ' ' + chunk.content).toLowerCase();
            return keywords.some((k: string) => k.length > 3 && matchText.includes(k));
        });

        const context = relevantChunks.length > 0
            ? relevantChunks.map(c => `[Context: ${c.title}] ${c.content}`).join('\n')
            : "No direct roadmap context found. Responding with general Jayeone OS philosophy.";

        // 2. Persona Engine (Simulated for Demo)
        // Ideally this calls Gemini 1.5 with a System Prompt: 
        // "You are the TriAiiag Ambassador Agent. Use this context: {context} to answer the user: {message}."

        let response = "";
        if (message.toLowerCase().includes("phase 6")) {
            response = "Phase 6 is our Sovereign Voice era. We're bridging the translation gap by cloning the farmer's actual voice grain while ensuring 100% biometric truth.";
        } else if (message.toLowerCase().includes("rla") || message.toLowerCase().includes("learning")) {
            response = "Our RLA pipeline uses a Qwen Actor for mass-simulation and a Gemini Critic for moral verification. We don't field-test guesses; we field-test mathematically proven results.";
        } else if (message.toLowerCase().includes("chemical") || message.toLowerCase().includes("sieve")) {
            response = "Jayeone OS is biologically pure. Our Triple-Gate Sieve burns chemical recommendations at the molecular level before they even reach the farmer's screen.";
        } else {
            response = `Analyzing your query about our architecture. As the TriAiiag Ambassador, I can confirm that our ${knowledge.architecture} design is the absolute global standard for agricultural trust. ${relevantChunks[0]?.content || "We define the future of sovereign farming."}`;
        }

        return NextResponse.json({
            response,
            contextCited: relevantChunks.map(c => c.title)
        });

    } catch (error) {
        console.error("[route] Error:", error);
        return NextResponse.json({ error: 'Failed to synthesize response' }, { status: 500 });
    }
}
