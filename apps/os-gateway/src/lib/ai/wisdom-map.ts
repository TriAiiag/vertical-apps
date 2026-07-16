"use client"

/**
 * PHASE 4.2.9: THE WISDOM MAP (INTERNAL)
 * Connects local Narpala GPS coordinates to Global Success Stories
 * based on soil profile and climatic similarity.
 */

export interface SuccessStory {
    id: string;
    title: string;
    location: string;
    impact: string;
    soil_type: 'clay' | 'sandy' | 'loamy' | 'laterite';
    relevance_score: number;
}

const GLOBAL_RESTORATION_DATABASE: SuccessStory[] = [
    {
        id: "sahara-green",
        title: "The Great Green Wall",
        location: "Sahara Desert",
        impact: "Restored 100M hectares of land using drought-resistant biology.",
        soil_type: "sandy",
        relevance_score: 0.95
    },
    {
        id: "china-loess",
        title: "Loess Plateau Transformation",
        location: "China",
        impact: "Massive erosion control and terrace farming restoration.",
        soil_type: "loamy",
        relevance_score: 0.88
    },
    {
        id: "netherlands-water",
        title: "Circular Water Management",
        location: "Netherlands",
        impact: "Zero-waste salt-water management for agriculture.",
        soil_type: "clay",
        relevance_score: 0.92
    }
];

/**
 * Maps current farm coordinates and soil type to a global restoration success story.
 * Used internally for AI context and distillation.
 */
export function getWisdomAnalogy(lat: number, lng: number, soilType: string): SuccessStory | null {
    // In a real implementation, this would use geospatial proximity and soil matching logic.
    // For the Narpala Pilot, we match based on the provided soilType.

    const normalizedSoil = soilType.toLowerCase();
    const match = GLOBAL_RESTORATION_DATABASE.find(s => s.soil_type === normalizedSoil);

    return match || GLOBAL_RESTORATION_DATABASE[0]; // Default to Sahara for restoration focus
}
