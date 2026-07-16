// ── KNOWN PHYTOCHEMICAL DATABASE ────────────────────────────────────
// JAYEONE OS — MOLECULAR KNOWLEDGE SOURCE OF TRUTH
// This is the seed. Grows as more remedies are validated.
// Each entry: what compound does what to which pathogen/pest

export const PHYTOCHEM_DB: Record<string, {
  compounds: string[];
  mechanisms: string[];
  effective_against: string[];
  ineffective_against: string[];
  optimal_concentration: string;
  failure_conditions: string[];
  climate_sensitivity: string;
  synergistic_with: string[];
}> = {
  "neem_oil": {
    compounds: ["Azadirachtin", "Nimbin", "Nimbidin", "Salannin"],
    mechanisms: [
      "Disrupts insect ecdysone hormone receptors — prevents larval molting",
      "Antifeedant — insects stop eating treated surfaces",
      "Oviposition deterrent — female insects avoid laying eggs",
      "Broad-spectrum antifungal via membrane disruption"
    ],
    effective_against: ["stem borer", "aphid", "whitefly", "thrips", "leaf miner", "powdery mildew", "early blight"],
    ineffective_against: ["bacterial wilt", "viral diseases", "soil-borne nematodes at surface application"],
    optimal_concentration: "0.3-0.5% (3-5ml per litre) with emulsifier",
    failure_conditions: [
      "UV degradation — loses 50% efficacy within 8 hours of sunlight exposure",
      "Below 0.1% concentration — insufficient azadirachtin",
      "pH above 8.5 — rapid hydrolysis of active compounds",
      "Water temperature above 40°C during mixing — denatures compounds"
    ],
    climate_sensitivity: "Degrades faster in tropical heat — apply at dusk or dawn",
    synergistic_with: ["garlic_extract", "soap_solution"]
  },

  "garlic_extract": {
    compounds: ["Allicin", "Diallyl disulfide", "Diallyl trisulfide", "Ajoene"],
    mechanisms: [
      "Allicin disrupts fungal cell membrane ergosterol synthesis",
      "Sulfur volatiles repel soft-bodied insects — direct contact toxicity",
      "Inhibits spore germination in fungal pathogens",
      "Broad-spectrum antimicrobial — disrupts microbial enzyme systems"
    ],
    effective_against: ["aphid", "spider mite", "fungal diseases", "powdery mildew", "downy mildew", "bacterial leaf spot"],
    ineffective_against: ["hard-bodied beetles", "deep soil pathogens"],
    optimal_concentration: "5-10ml crushed garlic juice per litre, or 50g crushed per litre water",
    failure_conditions: [
      "Boiling destroys allicin — always use raw, crushed garlic",
      "Storage beyond 48 hours — allicin oxidizes rapidly",
      "Over-dilution below 1% — insufficient sulfur compound concentration",
      "Combined with alkaline solutions — rapid allicin breakdown"
    ],
    climate_sensitivity: "Prepare fresh daily in hot climates. Sulfur evaporates faster above 35°C.",
    synergistic_with: ["neem_oil", "chilli_extract", "soap_solution"]
  },

  "jeevamrutha": {
    compounds: ["Lactobacillus spp.", "beneficial fungi spores", "cytokinin-like compounds", "nitrogen fractions", "micronutrients"],
    mechanisms: [
      "Introduces millions of beneficial microorganisms per ml",
      "Competing microflora suppresses pathogenic fungi and bacteria",
      "Cow urine cytokinin-analogs stimulate plant immune response",
      "Improves soil microbiome — indirect disease resistance via plant health",
      "Jaggery feeds beneficial bacteria — accelerates colonization"
    ],
    effective_against: ["soil fungi", "root rot", "general plant stress", "nutrient deficiency"],
    ineffective_against: ["fast-spreading viral diseases", "severe acute fungal infection — too slow"],
    optimal_concentration: "10-20 litres per acre, diluted 1:10 with water for foliar",
    failure_conditions: [
      "Under-fermentation below 48 hours — insufficient microbial population",
      "Over-fermentation beyond 10 days — pH drops, kills beneficial bacteria",
      "Chemical water (chlorinated) — kills live cultures on contact",
      "Application in direct sun — UV kills surface microorganisms"
    ],
    climate_sensitivity: "Fermentation faster in heat — check at 48h in summer vs 72h in winter",
    synergistic_with: ["panchagavya", "dashparni_extract"]
  },

  "chilli_extract": {
    compounds: ["Capsaicin", "Dihydrocapsaicin", "Capsaicinoids"],
    mechanisms: [
      "Capsaicin binds TRPV1 pain receptors in insects — strong repellent",
      "Cell membrane irritant at high concentration — contact deterrent",
      "Antifungal at high concentration via membrane disruption"
    ],
    effective_against: ["soft-bodied insects", "aphid", "mite", "fungus gnat"],
    ineffective_against: ["hard beetles", "caterpillars with thick cuticle"],
    optimal_concentration: "50g fresh chilli boiled in 1L water, diluted 1:5",
    failure_conditions: [
      "Rain washes off within 2 hours — reapply after rain",
      "Beneficial insects affected — avoid during pollination period",
      "Loses potency after 3 days storage"
    ],
    climate_sensitivity: "More volatile in heat — stronger effect but shorter duration in summer",
    synergistic_with: ["garlic_extract", "neem_oil"]
  },

  "buttermilk_fermented": {
    compounds: ["Lactobacillus acidophilus", "Lactic acid", "Bacteriocins", "Hydrogen peroxide (trace)"],
    mechanisms: [
      "Competitive exclusion — Lactobacillus occupies leaf surface before pathogenic fungi",
      "Lactic acid lowers leaf surface pH to 4-5 — hostile to powdery mildew spores",
      "Bacteriocins directly inhibit certain bacterial pathogens",
      "Enzymes break down fungal cell walls"
    ],
    effective_against: ["powdery mildew", "early blight", "bacterial leaf spot", "damping off"],
    ineffective_against: ["viral diseases", "nematodes", "soil-borne fusarium"],
    optimal_concentration: "10% fresh buttermilk in water — never pasteurized",
    failure_conditions: [
      "Pasteurized buttermilk has no live cultures — completely ineffective",
      "Combined with antibacterial substances — kills the active cultures",
      "Applied with very hard water — mineral salts inhibit bacteria"
    ],
    climate_sensitivity: "Works better in humid conditions — dry air kills surface bacteria quickly",
    synergistic_with: ["jeevamrutha"]
  },

  "cow_urine": {
    compounds: ["Urea", "Allantoin", "Phenolic acids", "Hippuric acid", "Mineral salts", "Natural hormones"],
    mechanisms: [
      "Urea hydrolyzes to ammonia at leaf surface — antimicrobial toxicity",
      "Allantoin promotes cell proliferation and wound healing in plants",
      "Phenolic acids have direct antifungal and antibacterial properties",
      "pH modifier — changes leaf surface chemistry hostile to pathogens"
    ],
    effective_against: ["fungal diseases", "bacterial diseases", "general pest deterrent"],
    ineffective_against: ["established viral infections", "deep root diseases"],
    optimal_concentration: "1:10 dilution for foliar, 1:20 for sensitive crops",
    failure_conditions: [
      "Concentrated application burns leaves — always dilute",
      "From sick or stressed animals — efficacy varies significantly",
      "Over 3 days old — ammonia escapes, loses key volatile compounds"
    ],
    climate_sensitivity: "Ammonia evaporates faster in heat — apply in cooler hours",
    synergistic_with: ["jeevamrutha", "neem_oil"]
  },

  "panchagavya": {
    compounds: ["Complex mix: cow products + fruit fermentation compounds", "Gibberellin-like plant growth hormones", "Beneficial microbial consortium", "Organic acids", "Vitamins B-complex"],
    mechanisms: [
      "Gibberellin-analogs stimulate plant growth and immune priming",
      "Microbial consortium colonizes leaf and soil surface — competitive exclusion",
      "Organic acid mix creates hostile environment for pathogens",
      "B-vitamins support plant metabolic enzyme systems"
    ],
    effective_against: ["general plant health", "stress recovery", "mild fungal issues", "improved crop immunity"],
    ineffective_against: ["acute severe infections — too slow acting", "direct pest kill"],
    optimal_concentration: "3% foliar (30ml per litre), 5L per acre soil drench",
    failure_conditions: [
      "Under-21-day fermentation — incomplete bioactive compound formation",
      "Skipped banana/coconut — missing key fermentation substrates",
      "Applied to water-stressed plants — absorption impaired"
    ],
    climate_sensitivity: "Year-round use but fermentation time varies by season",
    synergistic_with: ["jeevamrutha", "dashparni_extract"]
  },

  "soap_solution": {
    compounds: ["Fatty acid salts (saponins)", "Glycerol"],
    mechanisms: [
      "Disrupts insect cuticle wax layer — causes desiccation",
      "Blocks spiracles (breathing pores) in small insects",
      "Emulsifier — improves other remedy adhesion and penetration",
      "Cell membrane disruption on direct contact"
    ],
    effective_against: ["aphid", "mite", "whitefly", "mealybug", "soft-bodied insects"],
    ineffective_against: ["hard beetles", "caterpillars", "soil pests"],
    optimal_concentration: "2-5ml pure castile/neem soap per litre — not detergent",
    failure_conditions: [
      "Detergent (synthetic) burns leaves — use only natural soap",
      "Above 5% concentration damages leaf cuticle",
      "Hard water reduces effectiveness — calcium precipitates soap"
    ],
    climate_sensitivity: "Dries fast in heat — apply at dusk for contact time",
    synergistic_with: ["neem_oil", "garlic_extract"]
  }
};

export const NATURAL_INGREDIENT_WHITELIST = [
  "neem", "garlic", "chilli", "cow_urine", "cow_dung", "buttermilk", 
  "jaggery", "pulse_flour", "soil", "ginger", "tobacco", "soap_nut", 
  "aloe_vera", "turmeric", "onion", "ash", "milk", "marigold", 
  "custard_apple_leaf", "papaya_leaf", "guava_leaf"
];
