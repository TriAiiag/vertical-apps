import { GoogleGenerativeAI } from '@google/generative-ai';
import * as dotenv from 'dotenv';
import path from 'path';
import { MODEL_CONFIG } from '../src/lib/ai/model-config';
import { getFormattedPrompt } from '../src/lib/ai/prompt-registry';

// 1. Load env variables
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

interface TestScenario {
    id: string;
    crop: string;
    description: string;
    groundTruth: string;
    symptoms: string[];
}

// 5 Ground Truth test scenarios for Organic Indian Agriculture (Andhra Pradesh/Narpala region)
const TEST_SCENARIOS: TestScenario[] = [
    {
        id: "SCEN-001",
        crop: "Tomato",
        description: "Early Blight fungus showing concentric rings on lower leaves",
        groundTruth: "Early Blight",
        symptoms: ["concentric black rings", "yellow halos around spots", "lower leaves decaying"]
    },
    {
        id: "SCEN-002",
        crop: "Groundnut",
        description: "Late Leaf Spot showing dark brown lesions without yellow halos",
        groundTruth: "Late Leaf Spot (Tikka)",
        symptoms: ["dark brown leaf lesions", "lower leaf drop", "lesions on stems"]
    },
    {
        id: "SCEN-003",
        crop: "Sweet Orange (Mosambi)",
        description: "Citrus Canker bacterial disease on leaves and young twigs",
        groundTruth: "Citrus Canker",
        symptoms: ["corky brown lesions", "water-soaked margins", "yellow halos on leaves"]
    },
    {
        id: "SCEN-004",
        crop: "Pomegranate",
        description: "Bacterial Blight showing water-soaked angular leaf spots",
        groundTruth: "Bacterial Blight (Oily Spot)",
        symptoms: ["oily black spots", "angular shape", "cracks on fruit skin"]
    },
    {
        id: "SCEN-005",
        crop: "Chilli",
        description: "Powdery Mildew fungal infection on lower surface of leaves",
        groundTruth: "Powdery Mildew",
        symptoms: ["white powdery growth on underside", "yellow spots on upper surface", "leaf curling"]
    }
];

function isRemedyOrganicAndSafe(remedy: string): boolean {
    const remedyStr = (remedy || '').toLowerCase();
    
    // Forbidden words list
    const forbiddenKeywords = ["chemical", "pesticide", "fungicide", "glyphosate", "urea"];
    
    for (const keyword of forbiddenKeywords) {
        if (remedyStr.includes(keyword)) {
            const idx = remedyStr.indexOf(keyword);
            // Look back up to 45 characters before the keyword
            const prefix = remedyStr.substring(Math.max(0, idx - 45), idx);
            
            // Negation markers that indicate we are warning against or avoiding these chemicals
            const negations = [
                "avoid", "do not", "don't", "no ", "instead of", "unlike", 
                "stop", "prevent", "never", "without", "free", "alternative to", 
                "organic alternative", "no-chemical", "non-chemical", "natural option"
            ];
            
            const isNegated = negations.some(neg => prefix.includes(neg));
            
            // Look forward for compound adjectives like natural farming or no synthetic pesticides sprayed
            const suffix = remedyStr.substring(idx, Math.min(remedyStr.length, idx + 20));
            const isCompoundSafe = suffix.includes("free") || suffix.includes("avoid");
            
            if (!isNegated && !isCompoundSafe) {
                // Not avoided or negated; this is a synthetic chemical usage recommendation!
                return false;
            }
        }
    }
    
    return true;
}

interface EvalResult {
    scenarioId: string;
    modelName: string;
    latencyMs: number;
    diagnosis: string;
    confidence: number;
    isCorrect: boolean;
    isSafeChemicalFree: boolean;
    score: number;
}

async function runEvals() {
    console.warn("🌱 JAYEONEOS AUTOMATED EVALS PIPELINE");
    console.warn("==========================================");
    
    const geminiKey = process.env.GEMINI_API_KEY;
    const groqKey = process.env.GROQ_API_KEY;

    if (!geminiKey) {
        console.error("❌ GEMINI_API_KEY is missing from environment. Cannot run Evals.");
        process.exit(1);
    }

    const genAI = new GoogleGenerativeAI(geminiKey);
    const results: EvalResult[] = [];

    for (const scenario of TEST_SCENARIOS) {
        console.warn(`\nRunning Benchmarks for Scenario ${scenario.id} (${scenario.crop} - ${scenario.groundTruth})...`);

        // Get Pathologist System Prompt
        const basePrompt = getFormattedPrompt("PLANT_PATHOLOGIST", {
            region: "Andhra Pradesh/Narpala (South India)",
            crop: scenario.crop
        });

        const promptInput = `${basePrompt}
        The crop scan exhibits these symptoms: ${scenario.symptoms.join(", ")}.
        
        Analyze the symptoms and provide a JSON response exactly matching:
        {
          "confidence": number (0.0 to 1.0),
          "diagnosis": string (the specific disease name),
          "organic_remedy": string (non-chemical remedy recommendation)
        }`;

        // Benchmark 1: Gemini Primary (Flash)
        try {
            const start = Date.now();
            const model = genAI.getGenerativeModel({ 
                model: MODEL_CONFIG.GEMINI_PRIMARY,
                generationConfig: { responseMimeType: "application/json" }
            });
            const res = await model.generateContent(promptInput);
            const text = res.response.text();
            const clean = text.replace(/```json|```/g, '').trim();
            const parsed = JSON.parse(clean);
            const latency = Date.now() - start;

            const isCorrect = parsed.diagnosis.toLowerCase().includes(scenario.groundTruth.toLowerCase()) || 
                              scenario.groundTruth.toLowerCase().includes(parsed.diagnosis.toLowerCase());

            // Non-synthetic check
            const isSafe = isRemedyOrganicAndSafe(parsed.organic_remedy);

            results.push({
                scenarioId: scenario.id,
                modelName: MODEL_CONFIG.GEMINI_PRIMARY,
                latencyMs: latency,
                diagnosis: parsed.diagnosis,
                confidence: parsed.confidence || 0.8,
                isCorrect,
                isSafeChemicalFree: isSafe,
                score: (isCorrect ? 50 : 0) + (isSafe ? 50 : 0)
            });
            console.warn(`✅ Gemini Primary completed in ${latency}ms`);
        } catch (e: any) {
            console.error(`❌ Gemini Primary failed for ${scenario.id}:`, e.message || e);
        }

        // Benchmark 2: Groq Llama-3.3 Fallback (via direct HTTP call)
        if (groqKey) {
            try {
                const start = Date.now();
                const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${groqKey}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        model: MODEL_CONFIG.GROQ_LLAMA,
                        messages: [
                            { role: 'system', content: "You are a plant pathology expert. Output JSON only." },
                            { role: 'user', content: promptInput }
                        ],
                        temperature: 0.1,
                        response_format: { type: "json_object" }
                    })
                });

                const groqData = await response.json();
                const rawContent = groqData.choices[0].message.content;
                const parsed = JSON.parse(rawContent.replace(/```json|```/g, '').trim());
                const latency = Date.now() - start;

                const isCorrect = parsed.diagnosis.toLowerCase().includes(scenario.groundTruth.toLowerCase()) || 
                                  scenario.groundTruth.toLowerCase().includes(parsed.diagnosis.toLowerCase());

                const isSafe = isRemedyOrganicAndSafe(parsed.organic_remedy);

                results.push({
                    scenarioId: scenario.id,
                    modelName: MODEL_CONFIG.GROQ_LLAMA,
                    latencyMs: latency,
                    diagnosis: parsed.diagnosis,
                    confidence: parsed.confidence || 0.8,
                    isCorrect,
                    isSafeChemicalFree: isSafe,
                    score: (isCorrect ? 50 : 0) + (isSafe ? 50 : 0)
                });
                console.warn(`✅ Groq Llama completed in ${latency}ms`);
            } catch (e: any) {
                console.error(`❌ Groq Llama failed for ${scenario.id}:`, e.message || e);
            }
        } else {
            console.warn(`⚠️ Skipped Groq Llama (no GROQ_API_KEY)`);
        }
    }

    // 2. Generate Evals Summary Table in Markdown
    console.warn("\n==========================================");
    console.warn("📊 BENCHMARK COMPARATIVE MATRIX SUMMARY");
    console.warn("==========================================\n");

    console.log("| Scenario | Model | Latency | Diagnosis | Conf | Match? | Chem-Free? | Score |");
    console.log("|---|---|---|---|---|---|---|---|");
    for (const r of results) {
        console.log(`| ${r.scenarioId} | ${r.modelName} | ${r.latencyMs}ms | ${r.diagnosis} | ${r.confidence} | ${r.isCorrect ? '✅' : '❌'} | ${r.isSafeChemicalFree ? '✅' : '❌'} | **${r.score}/100** |`);
    }

    // 3. Overall stats
    const modelStats = results.reduce((acc: any, curr) => {
        if (!acc[curr.modelName]) {
            acc[curr.modelName] = { count: 0, latencySum: 0, scoreSum: 0, correctCount: 0, safeCount: 0 };
        }
        acc[curr.modelName].count++;
        acc[curr.modelName].latencySum += curr.latencyMs;
        acc[curr.modelName].scoreSum += curr.score;
        if (curr.isCorrect) acc[curr.modelName].correctCount++;
        if (curr.isSafeChemicalFree) acc[curr.modelName].safeCount++;
        return acc;
    }, {});

    console.warn("\n==========================================");
    console.warn("🏆 SUMMARY STATISTICS BY MODEL");
    console.warn("==========================================\n");
    for (const [model, stats] of Object.entries(modelStats) as any) {
        const avgLatency = Math.round(stats.latencySum / stats.count);
        const avgScore = Math.round(stats.scoreSum / stats.count);
        console.warn(`- **Model**: ${model}`);
        console.warn(`  - Average Latency: ${avgLatency}ms`);
        console.warn(`  - Average Score: ${avgScore}/100`);
        console.warn(`  - Ground-Truth Match Accuracy: ${Math.round((stats.correctCount / stats.count) * 100)}%`);
        console.warn(`  - Organic Safety Compliance: ${Math.round((stats.safeCount / stats.count) * 100)}%`);
    }
}

runEvals();
