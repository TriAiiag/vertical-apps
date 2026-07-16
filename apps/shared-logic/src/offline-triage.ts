// A lightweight, zero-dependency signal lookup table.
// Extracted from the Bayer Rule Engine's TOP_50_PRESCRIPTIONS.
// This runs on-device with no network call required.

export interface OfflineTriageResult {
    signal: string;
    advice: string;
    urgency: 'low' | 'medium' | 'high';
    isOfflineHonest: true;
    pendingCloudSync: true;
}

// Symptom keywords → immediate advice
// Sourced from local-wisdom.ts prescriptions
const OFFLINE_SIGNAL_MAP: Record<string, { advice: string; urgency: 'low' | 'medium' | 'high' }> = {
    'yellow':      { advice: "Possible nutrient deficiency. Apply jeevamrit or compost tea if available. Avoid overhead watering.", urgency: 'medium' },
    'spots':       { advice: "Possible fungal infection. Remove affected leaves. Avoid wetting foliage. Cloud sync will give a full diagnosis.", urgency: 'high' },
    'wilt':        { advice: "Check soil moisture. If soil is wet, reduce watering — root rot risk. If dry, irrigate immediately.", urgency: 'high' },
    'holes':       { advice: "Pest activity detected. Check undersides of leaves for insects. Neem solution may help if temperature is below 35°C.", urgency: 'medium' },
    'rust':        { advice: "Orange rust pustules indicate fungal infection. Remove infected leaves. Do not compost.", urgency: 'high' },
    'healthy':     { advice: "Plant appears healthy. Continue current care. Full analysis will confirm on sync.", urgency: 'low' },
    'drooping':    { advice: "Heat stress or water deficit. Move to shade if possible. Irrigate in the cooler part of the day.", urgency: 'medium' },
    'burn':        { advice: "Possible chemical burn or heat scorch. Do not apply any spray until the plant recovers.", urgency: 'high' },
};

export function runOfflineTriage(farmerNotes: string): OfflineTriageResult {
    const lower = farmerNotes.toLowerCase();
    const URGENCY_RANK = { high: 3, medium: 2, low: 1 };

    let topMatch: { keyword: string; advice: string; urgency: 'low' | 'medium' | 'high' } | null = null;

    for (const [keyword, result] of Object.entries(OFFLINE_SIGNAL_MAP)) {
        if (lower.includes(keyword)) {
            if (!topMatch || URGENCY_RANK[result.urgency] > URGENCY_RANK[topMatch.urgency]) {
                topMatch = { keyword, ...result };
            }
        }
    }

    if (topMatch) {
        return {
            signal: topMatch.keyword,
            advice: topMatch.advice,
            urgency: topMatch.urgency,
            isOfflineHonest: true,
            pendingCloudSync: true,
        };
    }

    return {
        signal: 'unknown',
        advice: "Your images are safely stored. This scan will be sent to the Jayeone Arbiter automatically when a connection is detected.",
        urgency: 'low',
        isOfflineHonest: true,
        pendingCloudSync: true,
    };
}
