import { DiseaseAnalysis } from './types';
import { runOfflineTriage } from './offline-triage';

/**
 * Identify disease using local logic when offline.
 * Provides immediate triage advice based on local knowledge base.
 */
export async function identifyDiseaseOffline(
    images: string[],
    lat: number,
    lng: number,
    farmerNotes?: string
): Promise<DiseaseAnalysis> {
    // Simulate slight analysis delay for UX feel
    await new Promise(resolve => setTimeout(resolve, 800));

    const triage = runOfflineTriage(farmerNotes || '');

    return {
        disease_name: triage.signal === 'unknown' ? "Scan saved — pending sync" : `Possible ${triage.signal} (Local Triage)`,
        confidence: triage.signal === 'unknown' ? 0 : 35,
        urgency: triage.urgency,
        suggestion: triage.advice,
        remedy: "Full prescription requires Cloud Sync",
        isOfflineHonest: true
    };
}
