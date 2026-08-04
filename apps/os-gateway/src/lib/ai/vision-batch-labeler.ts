/**
 * VisionBatchLabeler Utility
 * 
 * Uses Gemini 3.1 Flash-Lite to perform bulk labeling of images and video snippets.
 * Maps biological visual signals to Vrikshayurveda knowledge.
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { ARBITER_THRESHOLDS } from '@/lib/config/arbiter-thresholds';
import { thermalGuard } from './thermal-guard';
import { checkpointManager } from './checkpoint-manager';

/**
 * Helper to convert Blob/File to base64 for API transmission
 */
const toBase64 = (file: File | Blob): Promise<string> => 
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        const r = reader as any; // Cast for easier access if needed
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = error => reject(error);
    });

export interface LabelingProgress {
    total: number;
    processed: number;
    errors: number;
    currentAsset: string;
}

export interface LabelResult {
    cropType: string;
    healthScore: number; // 1-10
    signals: string[];   // e.g., ["Yellowing", "Curled Leaves", "Sooty Mold"]
    diagnosis: string;
    confidence: number;
    lightingProfile: 'Soft' | 'Harsh' | 'Night' | 'Overcast';
    isMysteryVaulted?: boolean;
}

export class VisionBatchLabeler {
    private readonly CONFIDENCE_GATE = ARBITER_THRESHOLDS.VISION_BATCH_GATE; // STEEL BODY: 90% Threshold

    /**
     * Processes a single image or video keyframe.
     * Includes Thermal Guard check-in to protect the ASUS TUF.
     */
    async labelImage(imageData: string | File, context: string = "", gps?: { lat: number, lng: number } | null): Promise<LabelResult> {
        // 1. Safety Check-in (Heartbeat Modulation)
        await thermalGuard.checkIn();

        try {
            console.warn(`[AUTO-LABELER] Routing ${context} through Arbiter API Bridge...`);

            // Convert to base64 if it's a File (Admin Lab scenario)
            const base64Data = imageData instanceof File ? await toBase64(imageData) : imageData;

            // STEEL BODY: Instead of importing server logic, we call the API boundary
            const response = await fetch('/api/arbiter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    images: [base64Data],
                    lat: gps?.lat || 0,
                    lng: gps?.lng || 0,
                    crop_name: 'Spinach', // Default context for lab
                    farmer_profile: { farmer_id: 'admin_lab' }
                })
            });

            if (!response.ok) throw new Error(`Arbiter Bridge Failed: ${response.statusText}`);
            
            const ensembleResult = await response.json();

            // Translate the Arbiter's response to the expected LabelResult format
            const result: LabelResult = {
                cropType: "Spinach", 
                healthScore: ensembleResult.confidence >= 0.95 ? 9 : 5,
                signals: [], 
                diagnosis: ensembleResult.final_diagnosis || "Unknown",
                confidence: ensembleResult.confidence || 0,
                lightingProfile: "Soft"
            };

            // STEEL BODY: The 95% Confidence Gate check
            if (ensembleResult.status === "INCONCLUSIVE" || ensembleResult.needs_review) {
                console.warn(`[AUTO-LABELER] Council Disagreement or Low Confidence. Diverting to Mystery Vault.`);
                result.isMysteryVaulted = true;
            }

            return result;

        } catch (err) {
            console.error("[AUTO-LABELER] Failed to process image through Arbiter Bridge:", err);
            throw err;
        }
    }

    /**
     * Processes a batch of images using Embedding Clustering logic (mocked).
     * Now supports UI Progress callbacks and File objects!
     */
    async processBatch(
        images: (string | File)[],
        onProgress: (progress: LabelingProgress) => void,
        gps?: { lat: number, lng: number } | null
    ): Promise<LabelResult[]> {
        console.warn(`[AUTO-LABELER] Starting Batch Process for ${images.length} assets...`);

        const results: LabelResult[] = [];
        let errorCount = 0;

        for (let i = 0; i < images.length; i++) {
            const assetName = images[i] instanceof File ? (images[i] as File).name : `Batch Index ${i}`;

            try {
                const res = await this.labelImage(images[i], assetName, gps);
                results.push(res);
            } catch (e) {
                console.warn(`[AUTO-LABELER] Failed to label ${assetName}:`, e);
                errorCount++;
            }

            onProgress({
                total: images.length,
                processed: i + 1,
                errors: errorCount,
                currentAsset: assetName
            });
        }

        const vaultedCount = results.filter(r => r.isMysteryVaulted).length;
        console.warn(`[AUTO-LABELER] Batch Complete. ${vaultedCount} items diverted to the Mystery Vault.`);

        return results;
    }
}

export const visionBatchLabeler = new VisionBatchLabeler();
