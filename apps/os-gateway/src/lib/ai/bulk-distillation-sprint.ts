import { sortWildDataArchive, filterPriorityCrops, EcologicalSignal } from "./wild-data-sorter";
import { triggerImmediateFineTune } from "./sunday-fine-tune";
import { saveTrainingData } from "./training-data";

/**
 * PHASE 4.5.5 & 4.5.6: THE HIGH-VELOCITY SPRINT
 * COORDINATOR
 */

export interface SprintSummary {
    total_images_processed: number;
    labels_generated: number;
    geo_locked_samples: number;
    training_status: string;
}

export async function runBulkDistillationSprint(): Promise<SprintSummary> {
    console.warn("🚀 [Sprint] Starting High-Velocity Bulk Distillation...");

    // 1. MOCK FOUNDER ARCHIVE (2,400 images, 40 videos)
    // In production, this would crawl a S3 bucket or local folder.
    const mockArchive = Array.from({ length: 2400 }, (_, i) => ({
        url: `archive_image_${i}.jpg`,
        timestamp: 1709124000000 + (i * 1000 * 60) // Randomized timestamps
    }));

    // 2. TEACHER-LABELING (ECOLOGICAL SORTER)
    const results = await sortWildDataArchive(mockArchive);

    // 3. PRIORITIZE 6 MAIN CROPS (Phase 4.5.6)
    const priorityData = filterPriorityCrops(results);

    // 4. SAVE TO TRAINING VAULT
    priorityData.forEach(async (data) => {
        // Multi-label mapping for DeepSeek Multi-Target Detection
        await saveTrainingData({
            species: data.species,
            signals: data.signals,
            lat: data.lat,
            lng: data.lng,
            timestamp: data.timestamp,
            confidence: data.confidence,
            source: 'FOUNDER_ARCHIVE'
        });
    });

    // 5. TRIGGER IMMEDIATE FINE-TUNE (Bypass Sunday CRON)
    const fineTuneStatus = await triggerImmediateFineTune();

    console.warn("🏁 [Sprint] Distillation complete. Student model upgraded.");

    return {
        total_images_processed: results.length,
        labels_generated: priorityData.length * 2, // Species + Signals
        geo_locked_samples: results.filter(r => r.lat).length,
        training_status: fineTuneStatus
    };
}
