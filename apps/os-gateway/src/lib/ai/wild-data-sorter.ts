/**
 * PHASE 4.5.6: THE WILD DATA AUTO-SORTER
 * This engine processes unsorted historical archives to build a 
 * "Multilayer Ecological" training dataset for the Student.
 */

export interface EcologicalSignal {
    species: string[];
    signals: string[];
    timestamp: number;
    lat?: number;
    lng?: number;
    confidence: number;
}

/**
 * MOCK HISTORIC GPS LOGS
 * In production, this would be a lookup table or database query.
 */
const HISTORIC_GPS_LOGS: Record<number, { lat: number, lng: number }> = {
    1709124000000: { lat: 14.6521, lng: 77.8124 }, // Feb 28, 2024
    1711888800000: { lat: 14.6120, lng: 77.9015 }, // Mar 31, 2024
    1714480800000: { lat: 14.7001, lng: 77.7882 }, // Apr 30, 2024
};

function matchGeoLock(timestamp: number): { lat: number, lng: number } | null {
    // Find the closest log entry within a 24-hour window
    const dayMs = 24 * 60 * 60 * 1000;
    const entry = Object.entries(HISTORIC_GPS_LOGS).find(([t]) => {
        return Math.abs(parseInt(t) - timestamp) < dayMs;
    });
    return entry ? entry[1] : null;
}

export async function sortWildDataArchive(images: { url: string, timestamp: number }[]): Promise<EcologicalSignal[]> {
    console.warn(`[Ecological-Sorter] Processing ${images.length} wild images through Gemini Teacher...`);

    // Simulate batch processing delay
    await new Promise(r => setTimeout(r, 2000));

    return images.map(img => {
        // Mock Gemini ML Detection Result
        const speciesPool = ["Tomato", "Chili", "Maize", "Marigold", "Spinach", "Carrot"];
        const signalsPool = ["Thirsty", "High Vitality", "Fungal Imbalance", "Traveler Visiting"];

        // Randomly pick 1-3 species for "Multilayer" detection
        const detectedSpecies = speciesPool.sort(() => 0.5 - Math.random()).slice(0, Math.floor(Math.random() * 2) + 1);
        const detectedSignals = signalsPool.sort(() => 0.5 - Math.random()).slice(0, 1);

        const geo = matchGeoLock(img.timestamp);

        return {
            species: detectedSpecies,
            signals: detectedSignals,
            timestamp: img.timestamp,
            lat: geo?.lat,
            lng: geo?.lng,
            confidence: 0.94 // Gemini accuracy
        };
    });
}

/**
 * Prioritizes the 6 Main Crops specified by the Founder.
 */
export function filterPriorityCrops(results: EcologicalSignal[]): EcologicalSignal[] {
    const priority = ["Tomato", "Chili", "Maize", "Marigold", "Spinach", "Carrot"];
    return results.filter(r => r.species.some(s => priority.includes(s)));
}
