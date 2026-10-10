// Nutrition data per 100g for common Indian farm products
// Source: IFCT (Indian Food Composition Tables) 2024

export interface NutritionInfo {
    calories: number;       // kcal
    protein: number;        // grams
    fiber: number;          // grams
    vitaminA: number;       // mcg
    vitaminC: number;       // mg
    iron: number;           // mg
    calcium: number;        // mg
    potassium: number;      // mg
    carbs: number;          // grams
    fat: number;            // grams
    healthBenefits: string[];
    dailyValueNote: string; // e.g. "1 serving = 15% of daily Vitamin C"
}

// Daily Recommended Values (Adult)
export const DAILY_VALUES = {
    calories: 2000,
    protein: 55,
    fiber: 28,
    vitaminA: 900,
    vitaminC: 90,
    iron: 18,
    calcium: 1000,
    potassium: 3500,
    carbs: 275,
    fat: 78,
};

// Nutrition database keyed by product name (lowercase)
export const NUTRITION_DB: Record<string, NutritionInfo> = {
    // === FRESH VEGETABLES ===
    tomato: {
        calories: 18, protein: 0.9, fiber: 1.2, vitaminA: 42, vitaminC: 14,
        iron: 0.3, calcium: 11, potassium: 237, carbs: 3.9, fat: 0.2,
        healthBenefits: ["Contains lycopene", "Source of Vitamin C", "Low in calories"],
        dailyValueNote: "2 tomatoes = 30% daily Vitamin C"
    },
    spinach: {
        calories: 23, protein: 2.9, fiber: 2.2, vitaminA: 469, vitaminC: 28,
        iron: 2.7, calcium: 99, potassium: 558, carbs: 3.6, fat: 0.4,
        healthBenefits: ["Source of iron", "High in Vitamin A", "Contains calcium"],
        dailyValueNote: "100g spinach = 52% daily Vitamin A + 15% daily Iron"
    },
    brinjal: {
        calories: 25, protein: 1, fiber: 3, vitaminA: 23, vitaminC: 2.2,
        iron: 0.2, calcium: 9, potassium: 229, carbs: 5.7, fat: 0.2,
        healthBenefits: ["High in fiber", "Low in calories", "Contains antioxidants"],
        dailyValueNote: "High in fiber — 3g per 100g"
    },
    okra: {
        calories: 33, protein: 1.9, fiber: 3.2, vitaminA: 36, vitaminC: 23,
        iron: 0.6, calcium: 82, potassium: 299, carbs: 7.5, fat: 0.2,
        healthBenefits: ["High in fiber", "Source of Vitamin C", "Contains folate"],
        dailyValueNote: "100g bhindi = 25% daily Vitamin C"
    },
    carrot: {
        calories: 41, protein: 0.9, fiber: 2.8, vitaminA: 835, vitaminC: 5.9,
        iron: 0.3, calcium: 33, potassium: 320, carbs: 9.6, fat: 0.2,
        healthBenefits: ["High in Vitamin A", "Source of fiber"],
        dailyValueNote: "1 carrot = 93% daily Vitamin A"
    },
    drumstick: {
        calories: 37, protein: 2.1, fiber: 2, vitaminA: 74, vitaminC: 141,
        iron: 0.4, calcium: 30, potassium: 461, carbs: 8.5, fat: 0.2,
        healthBenefits: ["High in Vitamin C", "Contains potassium", "Source of fiber"],
        dailyValueNote: "100g = 157% daily Vitamin C"
    },

    // === FRUITS ===
    banana: {
        calories: 89, protein: 1.1, fiber: 2.6, vitaminA: 3, vitaminC: 8.7,
        iron: 0.3, calcium: 5, potassium: 358, carbs: 22.8, fat: 0.3,
        healthBenefits: ["Source of potassium", "Source of carbohydrates (energy)"],
        dailyValueNote: "1 banana = 10% daily Potassium"
    },
    guava: {
        calories: 68, protein: 2.6, fiber: 5.4, vitaminA: 31, vitaminC: 228,
        iron: 0.3, calcium: 18, potassium: 417, carbs: 14.3, fat: 1,
        healthBenefits: ["Very high in Vitamin C", "High in fiber"],
        dailyValueNote: "1 guava = 253% daily Vitamin C"
    },

    // === MASALA POWDERS ===
    turmeric: {
        calories: 312, protein: 9.7, fiber: 22.7, vitaminA: 0, vitaminC: 0.7,
        iron: 55, calcium: 168, potassium: 2080, carbs: 67.1, fat: 3.3,
        healthBenefits: ["High in iron", "Contains curcumin", "High in fiber"],
        dailyValueNote: "1 tsp turmeric = 16% daily Iron"
    },
    chilli: {
        calories: 282, protein: 15.9, fiber: 34.8, vitaminA: 1483, vitaminC: 76,
        iron: 14.3, calcium: 278, potassium: 2014, carbs: 49.7, fat: 5.8,
        healthBenefits: ["High in Vitamin A", "Source of Vitamin C", "Contains capsaicin"],
        dailyValueNote: "Rich in Vitamin A"
    },

    // === JAGGERY & SWEETS ===
    jaggery: {
        calories: 383, protein: 0.4, fiber: 0, vitaminA: 0, vitaminC: 0,
        iron: 11, calcium: 80, potassium: 460, carbs: 97, fat: 0.1,
        healthBenefits: ["Contains iron", "Traditional unrefined sweetener"],
        dailyValueNote: "10g jaggery = 6% daily Iron"
    },

    // === OILS ===
    "groundnut oil": {
        calories: 884, protein: 0, fiber: 0, vitaminA: 0, vitaminC: 0,
        iron: 0, calcium: 0, potassium: 0, carbs: 0, fat: 100,
        healthBenefits: ["Contains Vitamin E", "High smoke point for frying"],
        dailyValueNote: "1 tbsp = dietary fat for cooking"
    },
    "coconut oil": {
        calories: 862, protein: 0, fiber: 0, vitaminA: 0, vitaminC: 0,
        iron: 0, calcium: 0, potassium: 0, carbs: 0, fat: 100,
        healthBenefits: ["Contains medium-chain fats", "Traditional cooking oil"],
        dailyValueNote: "1 tbsp = dietary fat for cooking"
    },

    // === DRIED & POWDERED ===
    moringa: {
        calories: 64, protein: 9.4, fiber: 2, vitaminA: 378, vitaminC: 51.7,
        iron: 4, calcium: 185, potassium: 337, carbs: 8.3, fat: 1.4,
        healthBenefits: ["High in Vitamin C", "High in calcium", "Source of iron"],
        dailyValueNote: "1 tsp moringa powder = 10% daily Iron + 18% daily Calcium"
    },
};

// Extended categories for the storefront
export const PRODUCT_CATEGORIES = [
    { name: "All", emoji: "🛒" },
    { name: "Vegetables", emoji: "🥬" },
    { name: "Fruits", emoji: "🍎" },
    { name: "Groceries", emoji: "🛍️" },
    { name: "Masala & Spices", emoji: "🌶️" },
    { name: "Pickles & Preserves", emoji: "🫙" },
    { name: "Jaggery & Sweets", emoji: "🍬" },
    { name: "Oils & Soaps", emoji: "🫒" },
    { name: "Dried & Powdered", emoji: "🌿" },
    { name: "Snacks", emoji: "🍿" },
];

// Helper: Find nutrition for a product by name (fuzzy match)
export function getNutrition(productName: string): NutritionInfo | null {
    const lower = productName.toLowerCase();

    // Exact match first
    if (NUTRITION_DB[lower]) return NUTRITION_DB[lower];

    // Partial match
    for (const [key, value] of Object.entries(NUTRITION_DB)) {
        if (lower.includes(key) || key.includes(lower)) return value;
    }

    return null;
}

// Calculate % of daily value
export function dailyPercent(value: number, nutrient: keyof typeof DAILY_VALUES): number {
    return Math.round((value / DAILY_VALUES[nutrient]) * 100);
}
