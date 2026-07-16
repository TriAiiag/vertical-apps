import { DiseaseAnalysis } from "./disease-detection";
import { SCOUTING_LOCALES } from "@jayeone/shared-logic";
import { getLocalHealingAdvice } from "./local-wisdom";

/**
 * PHASE 4.5.3: OFFLINE INFERENCE ENGINE
 * In a production Capacitor app, this would use @tensorflow/tfjs-tflite.
 * Here we simulate high-confidence local inference and Expert Fallback.
 */

export interface DetectedObject {
    species: string;
    signal: string;
    advice: string;
    remedy: string;
}

export async function runOfflineInference(images: string[], voiceNoteText?: string): Promise<DiseaseAnalysis> {
    console.warn(`[Offline-Soul] Network disconnected. Saving scan locally...`);

    // Simulate small delay for UX awareness
    await new Promise(r => setTimeout(r, 1000));

    // Get locales, fallback to English
    const locEn = SCOUTING_LOCALES['en-IN'].offline;
    const locTe = SCOUTING_LOCALES['te-IN'].offline;

    return {
        disease_name: locEn.scanSaved,
        disease_te: locTe.scanSaved,
        immediate_rescue: locEn.noNet,
        immediate_rescue_te: locTe.noNet,
        isOfflineHonest: true,
        confidence: 0,
        urgency: "low",
        suggestion: "Your images and GPS coordinates are stored. Jayeone OS will resume analysis automatically once a stable signal is detected.",
        remedy: "Pending Connection",
        soil_foundation: "Pending Connection",
        soil_remedy: "Pending Connection",
        source_text: "Offline Mode: Honesty over Hallucination",
        reasoning: "User is currently in a dead-zone. Local TFLite model is disabled in favor of data integrity.",
        type: 'scan',
        isRecall: false
    };
}

/**
 * PHASE 4.9.2: DOCTOR-FIRST PROMPTER
 * Generates engaging heartbeat requests for the farmer.
 */
export function generateHeartbeatPrompt(farmerName: string, plotId: string): string {
    const prompts = [
        `Master ${farmerName}, I’m ready for your 48-hour 'Shield Scan' on Plot ${plotId}. Let's update your yield forecast and check for local pest threats.`,
        `The soil is calling, ${farmerName}. A quick 15s sweep of Plot ${plotId} will lock in your Emerald Glow and confirm our natural defense streak!`,
        `Efficiency Alert: Master, Plot ${plotId} is due for a vitality check. Let's show the world your dedication and keep the Sovereign Badge shining.`
    ];

    return prompts[Math.floor(Math.random() * prompts.length)];
}
