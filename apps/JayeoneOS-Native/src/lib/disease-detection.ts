import { DiseaseAnalysis, identifyDiseaseOffline } from '@jayeone/shared-logic';

export type { DiseaseAnalysis };

/**
 * Identify disease using local logic when offline.
 * Bridges to the shared honest offline placeholder.
 */
export async function identifyDisease(
    images: string[],
    lat: number,
    lng: number,
    notes?: string
): Promise<DiseaseAnalysis> {
    console.warn(`[Native-Detection] Running triage for ${images.length} images at ${lat}, ${lng}`);
    return await identifyDiseaseOffline(images, lat, lng, notes);
}
