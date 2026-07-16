/**
 * PHASE 4.5.3 & 4.5.4: THE MASTER OFFLINE KB
 * This file serves as the "Living Encyclopedia" for Jayeone OS.
 * It provides instant, offline wisdom for natural restoration.
 */

export interface NaturalFormulation {
    name: string;
    ingredients: string[];
    process: string;
    use_case: string;
}

export const FERMENTATION_SUITE: NaturalFormulation[] = [
    {
        name: "Jeevamrit",
        ingredients: ["Cow Dung (10kg)", "Cow Urine (10L)", "Jaggery (2kg)", "Pulse Flour (2kg)", "Farm Soil (Handful)"],
        process: "Mix in 200L water. Stir clockwise twice daily. Ferment for 7 days in shade.",
        use_case: "Universal vitality booster and soil microbial engine."
    },
    {
        name: "Dashparni Extract",
        ingredients: ["Neem leaves", "Castor leaves", "Papaya leaves", "Guava leaves", "Lantana leaves", "Cow Urine"],
        process: "Crush leaves and soak in cow urine for 40 days. Stir daily.",
        use_case: "Powerful broad-spectrum pest repellent and healer."
    },
    {
        name: "Sonthastra (Ginger-Garlic Extract)",
        ingredients: ["Dried Ginger (200g)", "Garlic Paste (1kg)", "Green Chili Paste (500g)", "Cow Urine (10L)"],
        process: "Boil ingredients in cow urine until reduced by half. Filter and cool.",
        use_case: "Effective against fungal signals and visiting travelers (pests)."
    }
];

export interface CompanionPair {
    crop: string;
    companion: string;
    benefit: string;
    type: 'trap' | 'nutrient' | 'repellent';
}

export const COMPANION_PLANTING_LOGIC: CompanionPair[] = [
    { crop: "Tomato", companion: "Marigold", benefit: "Repels soil-dwelling travelers (nematodes).", type: 'repellent' },
    { crop: "Chili", companion: "Maize", benefit: "Acts as a border 'trap crop' for aphids.", type: 'trap' },
    { crop: "Carrot", companion: "Leek", benefit: "Nutrient-sharing and confuses the carrot fly.", type: 'nutrient' },
    { crop: "Spinach", companion: "Mustard", benefit: "Trap crop for leaf miners.", type: 'trap' }
];

export interface HealingPrescription {
    signal: string;
    advice: string;
    formulation_ref?: string;
}

export const TOP_50_PRESCRIPTIONS: Record<string, HealingPrescription> = {
    "yellow_leaf_center": {
        signal: "Yellowing at the heart of the leaf",
        advice: "The soil is thirsty for microbes. Apply Jeevamrit solution to the root zone immediately.",
        formulation_ref: "Jeevamrit"
    },
    "white_spots_surface": {
        signal: "Powdery white spots on surface",
        advice: "A fungal imbalance is present. Mist with a mild Milk-Turmeric solution or Sonthastra.",
        formulation_ref: "Sonthastra"
    },
    "wilted_tip": {
        signal: "Drooping or wilted tips",
        advice: "Check soil moisture. If damp, it may be a root imbalance. Apply Ash-Water paste to the base.",
        formulation_ref: "Ash-Water Paste"
    },
    "pest_holes": {
        signal: "Small irregular holes in leaves",
        advice: "Visiting travelers are hungry. Apply Dashparni Extract as a repellent.",
        formulation_ref: "Dashparni Extract"
    },
    // PHASE 4.5.6: SPECIES-SPECIFIC ECOLOGICAL SIGNALS
    "tomato_leaf_roll": {
        signal: "Tomato Leaf Curling",
        advice: "The tomato life is seeking moisture balance. Mulch with straw and apply diluted Jeevamrit.",
        formulation_ref: "Jeevamrit"
    },
    "maize_streak": {
        signal: "Maize Leaf Streaking",
        advice: "Nutrient signal detected in Maize. Intercrop with legumes or apply rich Cow Urine foliar spray.",
        formulation_ref: "Cow Urine Spray"
    },
    "marigold_bloom_drop": {
        signal: "Marigold Flower Dropping",
        advice: "Marigold is sacrificing its life for the companions. Strengthen with Ash-Water solution at the base.",
        formulation_ref: "Ash-Water Solution"
    },
    // PHASE 4.5.8: MASTER SURGEON - THE 50+ KB LOCK
    "leaf_miner_trails": {
        signal: "Serpentine white trails in leaves",
        advice: "Leaf miners detected. Apply Dashparni Extract and intercrop with Mustard as a trap.",
        formulation_ref: "Dashparni Extract"
    },
    "aphid_cluster": {
        signal: "Clusters of small green/black insects on stems",
        advice: "Visiting travelers (aphids) are multiplying. Spray with sour buttermilk or diluted Neem oil.",
        formulation_ref: "Sour Buttermilk Spray"
    },
    "spider_mite_webbing": {
        signal: "Fine webbing on leaf undersides",
        advice: "Spider mites present in dry conditions. Increase humidity and spray with cold water + soap.",
        formulation_ref: "Water Mist"
    },
    "downy_mildew": {
        signal: "Yellow patches on top, gray fuzzy growth below",
        advice: "Fungal signals detected. Improve airflow and spray with Milk-Water solution.",
        formulation_ref: "Milk-Water Spray"
    },
    "black_spot_rose": {
        signal: "Circular black spots with fringed edges",
        advice: "Fungal imbalance. Prune affected leaves and apply Sonthastra.",
        formulation_ref: "Sonthastra"
    },
    "rust_orange_pustules": {
        signal: "Orange or brownish powdery pustules",
        advice: "Rust fungus detected. Apply sulfur-rich sprays or ginger-garlic extract.",
        formulation_ref: "Sonthastra"
    },
    "root_rot_smell": {
        signal: "Damp soil with a fermented/sour smell",
        advice: "Root life is suffocating. Stop watering and apply dry wood ash to absorb moisture.",
        formulation_ref: "Wood Ash"
    },
    "calcium_deficiency_blossom_end": {
        signal: "Dark, sunken spots at the bottom of fruit",
        advice: "Calcium pulse is low. Apply Eggshell tea or fermented calcium-phosphate (WCAP).",
        formulation_ref: "WCAP (Water Soluble Calcium Phosphate)"
    },
    "magnesium_deficiency_interveinal": {
        signal: "Yellowing between green veins on older leaves",
        advice: "Magnesium signal low. Spray with mild Epsom salt solution or apply rich compost.",
        formulation_ref: "Compost Tea"
    },
    "nitrogen_burn": {
        signal: "Dark green leaves with burnt/curled tips",
        advice: "Nitrogen over-vitality. Flush the soil with pure water and pause Jeevamrit.",
        formulation_ref: "Pure Water Flush"
    },
    "iron_chlorosis": {
        signal: "Bright yellow leaves with green network veins",
        advice: "Iron is locked in the soil. Lower pH with citrus peel water or apply chelated iron.",
        formulation_ref: "Citrus Water"
    },
    "boron_deficiency_hollow_stem": {
        signal: "Hollow or brown centers in stems/roots",
        advice: "Boron signal missing. Apply very diluted borax or localized seaweed extract.",
        formulation_ref: "Seaweed Extract"
    },
    "thrip_silvering": {
        signal: "Silvery or bronze scarring on leaves",
        advice: "Thrip activity detected. Use blue sticky traps and spray with garlic-chili extract.",
        formulation_ref: "Sonthastra"
    },
    "slug_irregular_holes": {
        signal: "Large irregular holes with slime trails",
        advice: "Slug travelers visiting at night. Create barriers of ash or salt-free sand.",
        formulation_ref: "Ash Barrier"
    },
    "damping_off_seedlings": {
        signal: "Seedlings collapsing at the soil line",
        advice: "Fungal threat to youth. Ensure new soil is sterile and reduce humidity.",
        formulation_ref: "Cinnamon Powder"
    },
    "mealybug_cotton_white": {
        signal: "Cottony white masses in leaf axils",
        advice: "Mealybugs present. Dab with alcohol or spray with fermented soap water.",
        formulation_ref: "Soap Water Spray"
    },
    "scale_bumpy_stems": {
        signal: "Hard, stationary bumps on stems",
        advice: "Scale insects feeding. Scrape off gently and apply a coating of Neem oil.",
        formulation_ref: "Neem Oil"
    },
    "stink_bug_pockmarks": {
        signal: "Small, cloudy pockmarks on developing fruit",
        advice: "Stink bug travelers. Hand-pick or use pheromone traps.",
        formulation_ref: "Manual Removal"
    },
    "fruit_fly_maggots": {
        signal: "Soft, rotting spots on fruit with small larvae",
        advice: "Fruit fly infestation. Bag developing fruit and use vinegar traps.",
        formulation_ref: "Vinegar Traps"
    },
    "bacterial_wilt": {
        signal: "Sudden wilting while the plant is still green",
        advice: "Bacterial signal inside the veins. Remove the plant immediately to protect neighbors.",
        formulation_ref: "Protective Isolation"
    },
    "early_blight_concentric": {
        signal: "Dark spots with target-like concentric rings",
        advice: "Early blight signal. Remove lower foliage to stop soil-splash infection.",
        formulation_ref: "Basal Pruning"
    },
    "late_blight_water_soaked": {
        signal: "Large water-soaked patches turning dark brown",
        advice: "Late blight (High Danger). Apply copper-based fungicides if natural healers fail.",
        formulation_ref: "Dashparni Extract (Heavy Dose)"
    },
    "mosaic_virus_mottling": {
        signal: "Mottled yellow and green patterns (Mosaic)",
        advice: "Viral signal detected. Control aphids (the carriers) and wash hands between plants.",
        formulation_ref: "Dashparni Extract (Carrier Control)"
    },
    "fusarium_vessel_browning": {
        signal: "Yellowing on one side of a leaf/stem",
        advice: "Vascular imbalance. Improve drainage and add predatory fungi like Trichoderma.",
        formulation_ref: "Trichoderma Solution"
    },
    "cercospora_leaf_spot": {
        signal: "Small grey spots with reddish-purple borders",
        advice: "Fungal leaf spot. Apply diluted sour buttermilk or Sonthastra.",
        formulation_ref: "Sour Buttermilk"
    },
    "septoria_dark_border": {
        signal: "Small white spots with dark borders and black dots",
        advice: "Fungal signal on lower foliage. Mulch heavily to prevent soil splash.",
        formulation_ref: "Heavy Mulch"
    },
    "anthracnose_sunken_lesions": {
        signal: "Dark, sunken lesions on stems or fruit",
        advice: "Fungal signal. Ensure seeds are clean and rotate crops next season.",
        formulation_ref: "Sonthastra"
    },
    "clubroot_deformed_roots": {
        signal: "Stunted growth and swollen, club-like roots",
        advice: "Soil-borne pathogen. Raise soil pH with lime or wood ash.",
        formulation_ref: "Wood Ash"
    },
    "powdery_mildew_cucurbits": {
        signal: "White flour-like dust on squash/cucumber leaves",
        advice: "Common fungal signal. Spray with 40% milk / 60% water solution in sunlight.",
        formulation_ref: "Milk Spray"
    },
    "whitefly_cloud": {
        signal: "Cloud of tiny white insects when disturbed",
        advice: "Whitefly activity. Use yellow sticky traps and apply Dashparni.",
        formulation_ref: "Dashparni Extract"
    },
    "cutworm_severed_stem": {
        signal: "Seedlings cut off at base overnight",
        advice: "Cutworm activity. Use cardboard collars around seedling stems.",
        formulation_ref: "Cardboard Collars"
    },
    "grasshopper_chewed_edges": {
        signal: "Large sections of leaf missing from edges",
        advice: "Grasshopper travelers. Encourage birds or apply garlic-pepper spray.",
        formulation_ref: "Garlic-Pepper Spray"
    },
    "armyworm_shredded_leaves": {
        signal: "Leaves appearing shredded or skeletonized",
        advice: "Armyworm travelers. Search leaf undersides for egg clusters and remove.",
        formulation_ref: "Manual Egg Removal"
    },
    "nematode_root_knots": {
        signal: "Knobby, swollen roots on a stunted plant",
        advice: "Soil nematodes detected. Intercrop with French Marigolds (Tagetes).",
        formulation_ref: "Marigold Intercrop"
    },
    "potassium_deficiency_brown_edges": {
        signal: "Burning/browning on the very edges of leaves",
        advice: "Potassium pulse is low. Apply wood ash or fermented fruit juice (FFJ).",
        formulation_ref: "FFJ (Fermented Fruit Juice)"
    },
    "phosphorus_deficiency_purple": {
        signal: "Purplish tint on lower leaves",
        advice: "Phosphorus signal low. Apply Fish Amino Acids or bone meal.",
        formulation_ref: "FAA (Fish Amino Acids)"
    },
    "zinc_deficiency_rosetting": {
        signal: "Small, narrow leaves bunched together (rosetting)",
        advice: "Zinc pulse missing. Apply chelated zinc or trace mineral dust.",
        formulation_ref: "Rock Dust"
    },
    "manganese_deficiency_bright": {
        signal: "Bright yellowing with veins staying green (top leaves)",
        advice: "Manganese signal low. Aerate soil and apply high-quality compost.",
        formulation_ref: "Compost Tea"
    },
    "copper_deficiency_spiraling": {
        signal: "Leaf tips spiraling or twisting",
        advice: "Copper pulse missing. Apply trace minerals or use copper tools sparingly.",
        formulation_ref: "Trace Minerals"
    },
    "sulfur_deficiency_pale": {
        signal: "Entire plant appears pale green/yellow (youngest leaves)",
        advice: "Sulfur signal low. Apply elemental sulfur or more organic matter.",
        formulation_ref: "Organic Matter"
    },
    "heat_stress_drooping": {
        signal: "Leaves drooping at midday, recovering at night",
        advice: "Excessive sun vitality. Provide temporary shade or mulching.",
        formulation_ref: "Straw Mulch"
    },
    "overwatering_edema": {
        signal: "Small bumps or blisters on leaf undersides",
        advice: "Water pressure too high inside the plant. Reduce watering frequency.",
        formulation_ref: "Air Dry"
    },
    "salt_toxicity_marginal_burn": {
        signal: "Browning on leaf edges after chemical use",
        advice: "Chemical residue/salt burn. Flush with massive amounts of clean water.",
        formulation_ref: "Purification Flush"
    }
};

/**
 * Retrieves healing wisdom for a detected signal.
 */
export function getLocalHealingAdvice(signalKey: string): HealingPrescription {
    return TOP_50_PRESCRIPTIONS[signalKey] || {
        signal: "Universal Crop Protection Signal",
        advice: "Apply Jeevamrutha to the soil and ensure proper hydration. Avoid any synthetic chemical inputs.",
        formulation_ref: "Jeevamrit"
    };
}

/**
 * Suggests a companion plant for a specific crop.
 */
export function getCompanionAdvice(cropName: string): CompanionPair | undefined {
    return COMPANION_PLANTING_LOGIC.find(p => cropName.toLowerCase().includes(p.crop.toLowerCase()));
}
