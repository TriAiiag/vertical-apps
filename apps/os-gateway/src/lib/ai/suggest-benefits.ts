/**
 * PHASE 5: HEALTH INTELLIGENCE - AI TAGGING (GEMINI HOOK)
 * This function uses Gemini to analyze product names/descriptions
 * and suggest relevant health benefits for the Jayeone OS.
 */

export interface SuggestedBenefit {
    benefit: string;
    reasoning: string;
}

// MAPPING: These must match health_conditions_mapping table
const RECOGNIZED_BENEFITS = [
    "Iron-Rich",
    "Low Glycemic",
    "High Fiber",
    "Potassium-Rich",
    "Beta-Carotene"
];

export async function suggestHealthBenefits(productName: string, description: string): Promise<SuggestedBenefit[]> {
    console.warn(`AI: Analyzing benefits for ${productName}...`);

    // NOTE: In production, install @google/generative-ai and use an API key.
    // For now, we implement a robust prompt-based skeletal structure.

    /* SAMPLE PROMPT FOR GEMINI:
       "As a Clinical Nutritionist and Agritech Specialist for Jayeone OS, 
       analyze this crop: '${productName}' - ${description}. 
       Select relevant benefits from this list: ${RECOGNIZED_BENEFITS.join(", ")}. 
       Return JSON format: [{ benefit: string, reasoning: string }] "
    */

    // MOCK AI LOGIC (Simulating Gemini output based on name matching)
    const suggestions: SuggestedBenefit[] = [];

    const combinedText = (productName + " " + description).toLowerCase();

    if (combinedText.includes("spinach") || combinedText.includes("beetroot") || combinedText.includes("leafy")) {
        suggestions.push({
            benefit: "Iron-Rich",
            reasoning: "Leafy greens and roots are high in non-heme iron, supporting hemoglobin levels."
        });
    }

    if (combinedText.includes("bitter gourd") || combinedText.includes("karela") || combinedText.includes("okra")) {
        suggestions.push({
            benefit: "Low Glycemic",
            reasoning: "These crops have natural insulin-like compounds that help manage blood sugar."
        });
    }

    if (combinedText.includes("carrot") || combinedText.includes("sweet potato") || combinedText.includes("papaya")) {
        suggestions.push({
            benefit: "Beta-Carotene",
            reasoning: "Orange/yellow crops are rich in Vitamin A precursors, essential for vision."
        });
    }

    if (combinedText.includes("banana") || combinedText.includes("garlic") || combinedText.includes("potato")) {
        suggestions.push({
            benefit: "Potassium-Rich",
            reasoning: "High potassium content helps regulate blood pressure and heart health."
        });
    }

    if (combinedText.includes("fiber") || combinedText.includes("beans") || combinedText.includes("whole")) {
        suggestions.push({
            benefit: "High Fiber",
            reasoning: "High dietary fiber supports digestive health and satiety."
        });
    }

    // Return unique suggestions
    return suggestions.filter((v, i, a) => a.findIndex(t => t.benefit === v.benefit) === i);
}
