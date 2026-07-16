export interface NutrientProfile {
    nutrientFocus: string;
    recommended: string[];
    explanation: string;
    keyNutrient: string;
    description: string;
}

export const NUTRIENT_MAPPING: NutrientProfile[] = [
    {
        nutrientFocus: "Blood Sugar Balance",
        recommended: ["Bitter Gourd", "Spinach", "Fenugreek", "Broccoli", "Okra"],
        explanation: "Low glycemic index and high fiber help regulate blood sugar.",
        keyNutrient: "Fiber & Polypeptide-p",
        description: "Optimal for maintaining steady energy levels throughout the day."
    },
    {
        nutrientFocus: "Iron Powerhouse",
        recommended: ["Spinach", "Beetroot", "Drumstick Leaves (Moringa)", "Pomegranate"],
        explanation: "Rich in iron and folates to boost hemoglobin.",
        keyNutrient: "Natural Iron & Folate",
        description: "Essential for blood health and combating fatigue."
    },
    {
        nutrientFocus: "Heart Rhythm",
        recommended: ["Garlic", "Banana", "Celery", "Sweet Potato", "Spinach"],
        explanation: "Potassium-rich foods help manage blood pressure levels.",
        keyNutrient: "Potassium & Allicin",
        description: "Supports cardiovascular strength and natural circulation."
    },
    {
        nutrientFocus: "Growth & Vision",
        recommended: ["Carrot", "Sweet Potato", "Spinach", "Milk", "Eggs"],
        explanation: "High in Vitamin A and Beta-carotene for vision and growth.",
        keyNutrient: "Vitamin A & Beta-carotene",
        description: "The building blocks for growing vision and immune strength."
    },
    {
        nutrientFocus: "Digestive Ease",
        recommended: ["Ginger", "Bottle Gourd", "Mint", "Papaya"],
        explanation: "Natural enzymes and high water content aid digestion.",
        keyNutrient: "Papain & Gingerol",
        description: "Gentle support for a healthy gut and nutrient absorption."
    }
];

export function getRecommendedProducts(nutrientNeeds: string[]): string[] {
    const recommendations = new Set<string>();
    nutrientNeeds.forEach(need => {
        const match = NUTRIENT_MAPPING.find(m =>
            m.nutrientFocus.toLowerCase() === need.toLowerCase() ||
            // Fallback for legacy data
            (need.toLowerCase() === "diabetes" && m.nutrientFocus === "Blood Sugar Balance") ||
            (need.toLowerCase() === "low iron" && m.nutrientFocus === "Iron Powerhouse") ||
            (need.toLowerCase() === "anemia" && m.nutrientFocus === "Iron Powerhouse") ||
            (need.toLowerCase() === "hypertension" && m.nutrientFocus === "Heart Rhythm") ||
            (need.toLowerCase() === "kids vitality" && m.nutrientFocus === "Growth & Vision")
        );
        if (match) {
            match.recommended.forEach(item => recommendations.add(item));
        }
    });
    return Array.from(recommendations);
}
