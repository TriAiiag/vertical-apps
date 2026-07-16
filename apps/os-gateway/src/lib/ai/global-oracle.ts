/**
 * THE GLOBAL ORACLE (Phase 8 Upgrade)
 * Manages Fast & Slow Pest-IL (Intelligence), Succession & Synergy (S2 Logic),
 * and the 72h Sovereign Learning Loop using Dynamic Vector RAG + Gemini Synthesis.
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { getSupabaseServerAdmin } from "../supabase";
import { embed } from "./embeddings";

export interface SovereignStrategy {
    id: string;
    targetSignal: string;
    immediateTacticalStrike: string; // Fast
    ecosystemShield: string; // Slow / Strategic
    trustScore: number;
}

export interface ComboPack {
    primaryCrop: string;
    companionDefenders: string[];
    biologicalGiftToNext: string;
    nextSuccessorCrop: string;
}

// S2_COMBOS (Succession & Synergy combos for standard crops across multi-regions)
const S2_COMBOS: Record<string, ComboPack> = {
    "beans": {
        primaryCrop: "Bush Beans",
        companionDefenders: ["Marigold (Nematode trap)", "Summer Savory (Beetle repulser)"],
        biologicalGiftToNext: "Dumps pure Nitrogen into the topsoil via root nodules.",
        nextSuccessorCrop: "Ginger / Turmeric (Heavy feeders)"
    },
    "spinach": {
        primaryCrop: "Sovereign Spinach",
        companionDefenders: ["Daikon Radish (Sub-soil aerator)", "Mustard (Leafminer trap)"],
        biologicalGiftToNext: "Leaves a shallow, loose root matrix perfect for deep taproots.",
        nextSuccessorCrop: "Carrots (Deep root zone exploiters)"
    },
    "groundnut": {
        primaryCrop: "Groundnut",
        companionDefenders: ["Marigold (Nematode trap)", "Cowpea (Cover defender)"],
        biologicalGiftToNext: "Enriches soil with slow-release organic nitrogen nodules.",
        nextSuccessorCrop: "Chilli"
    },
    "chilli": {
        primaryCrop: "Chilli",
        companionDefenders: ["Onion (Pest repeller)", "Marigold (Trap crop)"],
        biologicalGiftToNext: "Deep soil aeration and microbial root colonization.",
        nextSuccessorCrop: "Groundnut"
    },
    "sugarcane": {
        primaryCrop: "Sugarcane",
        companionDefenders: ["Soybean (Intercrop defender)", "Cowpea"],
        biologicalGiftToNext: "Dense biomass contribution to soil organic matter.",
        nextSuccessorCrop: "Onion"
    },
    "onion": {
        primaryCrop: "Onion",
        companionDefenders: ["Chilli (Repeller)", "Coriander"],
        biologicalGiftToNext: "Sulfur enrichment and natural soil pest repellent properties.",
        nextSuccessorCrop: "Sugarcane"
    },
    "wheat": {
        primaryCrop: "Wheat",
        companionDefenders: ["Mustard (Companion shield)", "Chickpea"],
        biologicalGiftToNext: "Sub-soil structure optimization and mycorrhizal host.",
        nextSuccessorCrop: "Cotton"
    },
    "cotton": {
        primaryCrop: "Cotton",
        companionDefenders: ["Pigeon Pea (Trap crop)", "Cowpea"],
        biologicalGiftToNext: "Deep taproot channels opening heavy clay sub-soils.",
        nextSuccessorCrop: "Wheat"
    }
};

/**
 * Executes a dynamic RAG + LLM query against the Master Knowledge Base.
 */
export async function queryOracleForHealing(
    signal: string,
    plotContext?: { crop_name: string; language: string; lat: number; lng: number }
): Promise<SovereignStrategy> {
    const cropName = plotContext?.crop_name || 'General';
    const lat = plotContext?.lat || 14.7176;
    const lng = plotContext?.lng || 77.8181;
    const language = plotContext?.language || 'en';

    const langNames: Record<string, string> = {
        te: "Telugu",
        mr: "Marathi",
        pa: "Punjabi",
        en: "English"
    };
    const languageName = langNames[language] || 'English';

    let contextText = "No specific RAG context found.";
    
    try {
        const embeddingResult = await embed(signal);
        const supabase = getSupabaseServerAdmin();
        const { data: matches, error } = await supabase.rpc('hybrid_rag_search', {
            query_embedding: embeddingResult.vector,
            query_text: signal,
            match_count: 3
        });

        if (error) {
            console.error("[GlobalOracle] hybrid_rag_search error:", error);
        } else if (matches && matches.length > 0) {
            contextText = matches.map((m: any) => `[Source: ${m.source}, Crop: ${m.crop_name || 'General'}]: ${m.content}`).join('\n\n');
        }
    } catch (e) {
        console.warn("[GlobalOracle] RAG query failed, relying on fallback context.", e);
    }

    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            throw new Error("Missing GEMINI_API_KEY env variable");
        }

        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

        const prompt = `You are a world-class agronomist and AI oracle for JayeoneOS.
Analyze the following crop disease/pest signal and environmental context:
- Disease/Pest Signal: ${signal}
- Crop: ${cropName}
- Location coordinates: Lat ${lat}, Lng ${lng}
- Language: ${languageName} (Ensure that both descriptions are written entirely in this language: ${languageName})

RAG Knowledge Base context:
${contextText}

Synthesize a response with two components:
1. Immediate Tactical Strike (Fast): Instant, practical organic remedy (e.g. spray foliar mix, mechanical removal, soap cold-mist) tailored for smallholder farms. Written in ${languageName}.
2. Ecosystem Shield (Slow/Strategic): Long-term organic/ecological practices to build resilience and soil immunity. Written in ${languageName}.

You MUST return a JSON object with this exact structure (do not wrap in markdown or anything, just plain JSON):
{
  "immediateTacticalStrike": "...",
  "ecosystemShield": "..."
}
`;

        const response = await model.generateContent(prompt);
        const text = response.response.text().trim();
        const cleanJson = text.replace(/^```json/, '').replace(/```$/, '').trim();
        const parsed = JSON.parse(cleanJson);

        return {
            id: `DYN-${Math.random().toString(36).substr(2, 6).toUpperCase()}`,
            targetSignal: signal,
            immediateTacticalStrike: parsed.immediateTacticalStrike || "Apply sour buttermilk spray.",
            ecosystemShield: parsed.ecosystemShield || "Increase crop diversity and air circulation.",
            trustScore: 95
        };

    } catch (err) {
        console.error("[GlobalOracle] LLM Synthesis failed, deploying static fallback strategy:", err);
        
        // Static offline localized fallback
        const offlineFallbacks: Record<string, Record<string, { strike: string; shield: string }>> = {
            te: {
                Groundnut: {
                    strike: "నివారణ: అఫిడ్స్ సమూహాలపై సబ్బు-నూనె మిశ్రమాన్ని లేదా చల్లని అమృత్ ధారను పిచికారీ చేయండి.",
                    shield: "రక్షణ: పొలం చుట్టూ బంతి పూల రక్షక పంటను వేయండి మరియు లేడీబగ్ కీటకాలను పెంచండి."
                },
                Chilli: {
                    strike: "నివారణ: లీఫ్ కర్ల్ వైరస్ నివారణకు వేపనూనె (5 మి.లీ/లీటర్) లేదా అల్లం-వెల్లుల్లి కషాయం పిచికారీ చేయండి.",
                    shield: "రక్షణ: నీరు నిల్వ ఉండకుండా డ్రైనేజీ వ్యవస్థను మెరుగుపరచండి మరియు వేప పిండి వాడండి."
                }
            },
            mr: {
                Sugarcane: {
                    strike: "उपाय: लाल कुज रोग रोखण्यासाठी बियाण्यांवर ट्रायकोडर्मा विरिडीची प्रक्रिया करा.",
                    shield: "संरक्षण: पिकांची फेरपालट करा आणि शेतात सोयाबीन किंवा हरभरा आंतरपीक म्हणून घ्या."
                },
                Onion: {
                    strike: "उपाय: तांबड्या डागांच्या नियंत्रणासाठी आंबट ताक (५ ली.) + हळद पाण्यात मिसळून फवारा.",
                    shield: "संरक्षण: कांदा पिकात जास्त पाणी साचू देऊ नका आणि हवा खेळती राहील अशी लागवड करा."
                }
            },
            pa: {
                Wheat: {
                    strike: "ਉਪਾਅ: ਕਣਕ ਦੀ ਕੁੰਗੀ (ਰਸਟ) ਦੇ ਪ੍ਰਭਾਵ ਨੂੰ ਘੱਟ ਕਰਨ ਲਈ ਖਮੀਰ ਕੀਤੀ ਹੋਈ ਲੱਸੀ ਦਾ ਛਿੜਕਾਅ ਕਰੋ।",
                    shield: "ਸੁਰੱਖਿਆ: ਬੀਜਾਂ ਨੂੰ ਬੀਜਣ ਤੋਂ ਪਹਿਲਾਂ ਟ੍ਰਾਈਕੋਡਰਮਾ ਨਾਲ ਸੋਧੋ ਅਤੇ ਲੇਗਿਊਮ ਫਸਲਾਂ ਨਾਲ ਫਸਲੀ ਚੱਕਰ ਅਪਣਾਓ।"
                },
                Cotton: {
                    strike: "ਉਪਾਅ: ਗੁਲਾਬੀ ਸੁੰਡੀ ਦੇ ਨਿਯੰਤਰਣ ਲਈ ਪ੍ਰਤੀ ਏਕੜ 5 ਫੇਰੋਮੋਨ ਟਰੈਪ ਲਗਾਓ ਅਤੇ ਨਿੰਮ ਦੇ ਘੋਲ ਦਾ ਛਿੜਕਾਅ ਕਰੋ।",
                    shield: "ਸੁਰੱਖਿਆ: ਖੇਤ ਦੇ ਚਾਰੋ ਪਾਸੇ ਜੰਤਰ ਦੀ ਫਸਲ ਲਗਾਓ ਅਤੇ ਜੈਵਿਕ ਨਿਯੰਤਰਣ ਅਪਣਾਓ।"
                }
            }
        };

        const cropFallbacks = offlineFallbacks[language]?.[cropName] || {
            strike: `Remedy for ${signal} in ${cropName}: Spray neem-soap solution immediately.`,
            shield: `Ecological practice: Introduce natural predators and trap crops.`
        };

        return {
            id: "FALLBACK-OFFLINE",
            targetSignal: signal,
            immediateTacticalStrike: cropFallbacks.strike,
            ecosystemShield: cropFallbacks.shield,
            trustScore: 80
        };
    }
}

/**
 * Fetches the required Combo-Pack to prevent Monocultures.
 */
export function buildSuccessionPlan(cropType: string): ComboPack {
    const combo = S2_COMBOS[cropType.toLowerCase()];
    if (combo) {
        return combo;
    }
    // Default Fallback
    return {
        primaryCrop: cropType,
        companionDefenders: ["Local Legume (Nitrogen fixer)", "Marigold (Trap crop)"],
        biologicalGiftToNext: "Increases soil organic carbon if stalks are mulched.",
        nextSuccessorCrop: "Cover Crop (Millet/Sorghum)"
    };
}

/**
 * 3. THE "GROUND-TRUTH" LEARNING VAULT
 */
export function execute72hPulse(strategyId: string, pixelShrank: boolean) {
    console.warn(`[GlobalOracle] 72h Pulse executed for strategy ${strategyId}. Success: ${pixelShrank}`);
}
