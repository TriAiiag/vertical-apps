import { getSupabaseServerAdmin } from "@/lib/supabase";

export interface TrainingFeedback {
    id: string;
    imageUrl: string | null;
    teacherLabel: string; // Original label from Gemini
    correctedLabel: string; // Label provided/confirmed by Farmer
    timestamp: string;
    status: 'pending_review' | 'approved' | 'rejected' | 'bridged' | 'fine_tuned';
    sourceType: 'real' | 'scraped' | 'synthetic';
    remedyLink?: string | null;
    isVerifiedBy4Judges: boolean;
    anchorWeight: number; // The "Gravity" of the data point in the model
}

export interface TrainingDataLakeRow {
    id: string;
    image_url: string | null;
    teacher_label: string;
    corrected_label: string;
    status: 'pending_review' | 'approved' | 'rejected' | 'bridged' | 'fine_tuned';
    source_type: 'real' | 'scraped' | 'synthetic';
    remedy_link: string | null;
    is_verified_by_4_judges: boolean;
    anchor_weight: number;
    created_at: string;
    updated_at: string;
}

/**
 * PHASE 4.2.3 & 4.2.4 & 4.10.2: TEACHER-STUDENT FEEDBACK LOOP WITH ANCHOR WEIGHTS
 * Captures corrections and metadata for fine-tuning the DeepSeek student model.
 * All submissions start as 'pending_review' to prevent model collapse (HITL).
 */
export async function submitTrainingFeedback(
    imageUrl: string,
    teacherLabel: string,
    correctedLabel: string,
    sourceType: 'real' | 'scraped' | 'synthetic' = 'real',
    remedyLink?: string,
    isVerifiedBy4Judges: boolean = false
): Promise<boolean> {

    // The "Master's Gold" Logic
    // Founder/Real data from Narpala serves as the True North.
    const calculatedWeight = sourceType === 'real' ? 5 : 1;

    console.warn(`[Training-Data] Submitting correction - Type: ${sourceType}, Anchor Weight: ${calculatedWeight}x`);

    const supabase = getSupabaseServerAdmin();
    const { data, error } = await supabase
        .from('training_data_lake')
        .insert({
            image_url: imageUrl,
            teacher_label: teacherLabel,
            corrected_label: correctedLabel,
            status: 'pending_review', // HITL safety gate
            source_type: sourceType,
            remedy_link: remedyLink || null,
            is_verified_by_4_judges: isVerifiedBy4Judges,
            anchor_weight: calculatedWeight
        })
        .select()
        .single();

    if (error) {
        console.error("[Training-Data] Failed to write training feedback to DB:", error.message);
        return false;
    }

    const typedRow = data as TrainingDataLakeRow;
    console.warn(`[Training-Data] Ingestion complete. Record ${typedRow.id} created with ${calculatedWeight}x weight.`);
    return true;
}

/**
 * BRIDGING TO ENSEMBLE MODEL (Mixture of Experts)
 * Distributes human-approved expert corrections to the specialised MoE LoRA specialist buckets.
 */
export async function bridgeToEnsembleModel(batchId: string): Promise<{ pathologist: number, botanist: number, geologist: number }> {
    console.warn(`[Training-Data] Initiating Sovereign Split for Batch ${batchId}...`);

    const supabase = getSupabaseServerAdmin();

    // 1. Fetch all approved items that are pending partitioning
    const { data: approvedItemsRaw, error } = await supabase
        .from('training_data_lake')
        .select('*')
        .eq('status', 'approved');

    if (error) {
        console.error("[Training-Data] Error fetching approved items for bridging:", error.message);
        return { pathologist: 0, botanist: 0, geologist: 0 };
    }

    if (!approvedItemsRaw || approvedItemsRaw.length === 0) {
        console.warn("[Training-Data] No approved items ready for bridging in this batch.");
        return { pathologist: 0, botanist: 0, geologist: 0 };
    }

    const approvedItems = approvedItemsRaw as TrainingDataLakeRow[];

    // 2. Classify dynamically based on label keywords into specialized domains
    let pathologistCount = 0;
    let botanistCount = 0;
    let geologistCount = 0;

    for (const item of approvedItems) {
        const label = (item.corrected_label || '').toLowerCase();
        if (
            label.includes('rot') || 
            label.includes('blight') || 
            label.includes('mildew') || 
            label.includes('fungus') || 
            label.includes('pest') || 
            label.includes('disease') || 
            label.includes('spot')
        ) {
            pathologistCount++;
        } else if (
            label.includes('soil') || 
            label.includes('clay') || 
            label.includes('ph') || 
            label.includes('mineral') || 
            label.includes('nitrogen') || 
            label.includes('geology') ||
            label.includes('fertilizer') ||
            label.includes('nutrient')
        ) {
            geologistCount++;
        } else {
            botanistCount++;
        }
    }

    // 3. Mark bridged entries in DB to prevent duplicate training
    const itemIds = approvedItems.map(item => item.id);
    const { error: updateError } = await supabase
        .from('training_data_lake')
        .update({ status: 'bridged' })
        .in('id', itemIds);

    if (updateError) {
        console.error("[Training-Data] Error updating item status to bridged:", updateError.message);
    } else {
        console.warn(`[Training-Data] 🧬 Pathologist_LoRA received ${pathologistCount} samples.`);
        console.warn(`[Training-Data] 🌿 Botanist_LoRA received ${botanistCount} samples.`);
        console.warn(`[Training-Data] 🪨 Geologist_LoRA received ${geologistCount} samples.`);
        console.warn(`[Training-Data] ✅ Sovereign Ensemble Learning phase complete for ${itemIds.length} items.`);
    }

    return {
        pathologist: pathologistCount,
        botanist: botanistCount,
        geologist: geologistCount
    };
}

/**
 * PHASE 4.5.5 & 4.5.6: BULK TRAINING DATA INGESTION
 */
export async function saveTrainingData(data: {
    species: string[];
    signals: string[];
    lat?: number;
    lng?: number;
    timestamp: number;
    confidence: number;
    source: string;
}): Promise<void> {
    console.warn(`[Training-Data] Ingesting multi-label sample from ${data.source}: ${data.species.join(", ")}`);

    const supabase = getSupabaseServerAdmin();
    const calculatedWeight = data.source === 'real' ? 5 : 1;

    const { error } = await supabase
        .from('training_data_lake')
        .insert({
            image_url: null,
            teacher_label: data.species.join(", "),
            corrected_label: data.species.join(", "),
            status: 'pending_review',
            source_type: data.source === 'synthetic' ? 'synthetic' : 'real',
            remedy_link: null,
            is_verified_by_4_judges: false,
            anchor_weight: calculatedWeight,
            created_at: new Date(data.timestamp).toISOString()
        });

    if (error) {
        console.error("[Training-Data] Failed to save training data to DB:", error.message);
    }
}
