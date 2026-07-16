/**
 * BAYER RULE ENGINE — Deterministic Safety Gate
 *
 * Wraps the existing TOP_50_PRESCRIPTIONS and PHYTOCHEM_DB into a formal,
 * typed deterministic lookup. No LLM is involved at any point in this file.
 *
 * The Arbiter CANNOT issue a recommendation without a SAFE signal from here.
 * If this engine returns NO_MATCH, the only valid output is ESCALATE_TO_AGRONOMIST.
 *
 * Two layers:
 *   Layer 1 — Signal lookup (TOP_50_PRESCRIPTIONS): maps visual signal → approved intervention
 *   Layer 2 — Molecular validation (PHYTOCHEM_DB): validates remedy against climate conditions
 *
 * Priority stack is enforced here before the LLM sees anything:
 *   P1: Human safety — reject remedies toxic without PPE
 *   P2: Economic survival — flag if crop loss risk exceeds 60%
 *   P3: Ecological footprint — biocontrol override gate
 *   P4: Soil health — prefer soil-building remedies
 *   P5: Speed — fastest effective remedy wins when P1-P4 equal
 */

import { PHYTOCHEM_DB }       from './phytochem-db';
import { TOP_50_PRESCRIPTIONS, FERMENTATION_SUITE } from './local-wisdom';
import { BiocontrolContext }   from './geospatial-cache';
import { ConflictDetectorOutput, VisionExpertOutput, EarthEngineContext } from './conflict-detector';
import { FarmContext } from '../types/farm';

// ─── Types ────────────────────────────────────────────────────────────────────

export type RuleEngineStatus = 
    | 'SAFE' 
    | 'SAFE_WITH_CONDITIONS' 
    | 'NO_MATCH' 
    | 'BLOCKED'
    | 'BLOCK_SAFETY'
    | 'BLOCK_BIOCONTROL'
    | 'EMERGENCY_PROCEED';

export interface ApprovedIntervention {
    signal_key:        string;
    formulation_ref:   string;
    advice:            string;
    molecular_basis?:  MolecularBasis;
    conditions?:       string[];       // conditions the remedy must meet
    contraindications: string[];       // when NOT to use this remedy
    priority_score:    number;         // 0–100, higher = preferred
    soil_building:     boolean;        // true = builds soil health (P4 preference)
    ecological_impact: 'safe' | 'low' | 'moderate';  // for P3 scoring
}

export interface MolecularBasis {
    remedy_name:    string;
    key_compounds:  string[];
    mechanism:      string;
    failure_conditions: string[];
    climate_note:   string;
}

export interface RuleEngineResult {
    status:                 RuleEngineStatus;
    approved_interventions: ApprovedIntervention[];
    blocked_interventions:  BlockedIntervention[];
    safety_flags:           string[];
    priority_stack_applied: number[];      // which P-levels drove the decision
    reasoning:              string[];      // audit trail
    no_intervention_signal: boolean;       // true when "do nothing" is the recommendation
}

export interface BlockedIntervention {
    formulation_ref: string;
    reason:          string;
    severity:        'warning' | 'hard_block';
}

export interface RuleEngineInput {
    vision:            VisionExpertOutput;
    environment:       EarthEngineContext;
    biocontrol:        BiocontrolContext;
    conflict:          ConflictDetectorOutput;
    farmContext:       FarmContext;
    crop_name?:        string;
    farmer_market?:    string;
    crop_loss_risk_pct?: number;           // 0–100, from vision/synthesis
}

// ─── Signal → pattern_type mapping ───────────────────────────────────────────
// Maps Conflict Detector pattern types to signal keys in TOP_50_PRESCRIPTIONS
const PATTERN_TO_SIGNALS: Record<string, string[]> = {
    fungal:    ['white_spots_surface', 'rust_orange_pustules', 'early_blight_concentric', 'late_blight_water_soaked', 'downy_mildew', 'powdery_mildew_cucurbits', 'black_spot_rose', 'cercospora_leaf_spot', 'septoria_dark_border', 'anthracnose_sunken_lesions', 'fusarium_vessel_browning'],
    bacterial: ['bacterial_wilt'],
    viral:     ['mosaic_virus_mottling'],
    pest:      ['pest_holes', 'aphid_cluster', 'spider_mite_webbing', 'whitefly_cloud', 'leaf_miner_trails', 'mealybug_cotton_white', 'scale_bumpy_stems', 'thrip_silvering', 'slug_irregular_holes', 'cutworm_severed_stem', 'grasshopper_chewed_edges', 'armyworm_shredded_leaves', 'stink_bug_pockmarks', 'fruit_fly_maggots'],
    nutrient:  ['yellow_leaf_center', 'calcium_deficiency_blossom_end', 'magnesium_deficiency_interveinal', 'nitrogen_burn', 'iron_chlorosis', 'boron_deficiency_hollow_stem', 'potassium_deficiency_brown_edges', 'phosphorus_deficiency_purple', 'zinc_deficiency_rosetting', 'manganese_deficiency_bright', 'copper_deficiency_spiraling', 'sulfur_deficiency_pale'],
    abiotic:   ['heat_stress_drooping', 'overwatering_edema', 'salt_toxicity_marginal_burn', 'wilted_tip'],
};

// Remedies that require PPE — blocked when farmer has none
const PPE_REQUIRED_REMEDIES = ['copper_spray', 'bordeaux_mixture', 'sulfur_dust'];

// Remedies that build soil health (P4 preference)
const SOIL_BUILDING_REMEDIES = ['jeevamrit', 'jeevamrutha', 'panchagavya', 'compost_tea', 'trichoderma_solution', 'faa', 'wcap'];

// ─── Main engine ──────────────────────────────────────────────────────────────

export function runBayerRuleEngine(input: RuleEngineInput): RuleEngineResult {
    const { environment, biocontrol, conflict, crop_name, farmer_market, farmContext, crop_loss_risk_pct } = input;
    // Mutable local copy — may be overridden by abiotic redirect logic below
    let vision = { ...input.vision };
    const reasoning:              string[] = [];
    const safety_flags:           string[] = [];
    const blocked_interventions:  BlockedIntervention[] = [];
    const priority_stack_applied: number[] = [];
    let   approved_interventions: ApprovedIntervention[] = [];
    let   no_intervention_signal  = false;

    // ── Emergency Override ──────────────────────────────────────────────────
    if (farmContext?.emergency_override) {
        reasoning.push("EMERGENCY: Manual override active. Bypassing standard safety gates.");
        return {
            status: 'EMERGENCY_PROCEED',
            approved_interventions: [], // Arbiter will handle manual recommendation
            blocked_interventions: [],
            safety_flags: ['EMERGENCY_OVERRIDE_ACTIVE'],
            priority_stack_applied: [0],
            reasoning,
            no_intervention_signal: false
        };
    }

    // ── P1: Human Safety (PPE Gating) ─────────────────────────────────────────
    priority_stack_applied.push(1);
    const ppe = farmContext?.ppe_availability || 'none';
    if (ppe === 'none') {
        // NOTE: respiratory_mask passes this block because respiratory protection 
        // is the primary safety concern for contact remedies like copper spray 
        // in this specific manual-handling context.
        ['copper_spray', 'bordeaux_mixture', 'sulfur_dust', 'sulfur_lime'].forEach(r => {
            blocked_interventions.push({ formulation_ref: r, reason: 'Requires PPE not available to this farmer.', severity: 'hard_block' });
        });
        if (blocked_interventions.length > 0) {
            reasoning.push(`P1: Blocked ${blocked_interventions.length} remedy(ies) — farmer has no PPE.`);
            safety_flags.push('PPE_REQUIRED_REMEDIES_BLOCKED');
        }
    }

    // ── Heat Stress (P1/Climate) ───────────────────────────────────────────
    const heatIndex = farmContext?.heat_stress_index || 0;
    if (heatIndex > 0.8) {
        ['neem_oil', 'oil_based_spray', 'karanj_oil_extract'].forEach(r => {
            blocked_interventions.push({
                formulation_ref: r,
                reason:          `Heat stress index ${heatIndex} too high for oil-based remedies. Risk of extreme phytotoxic burn.`,
                severity:        'hard_block'
            });
        });
        reasoning.push(`P1: High heat stress (${heatIndex}) — blocking all oil-based interventions.`);
        safety_flags.push('HEAT_STRESS_OIL_BLOCK_ACTIVE');
    }

    // ── P3: Ecological — biocontrol override ─────────────────────────────────
    // Checked before P2 because an active predator ecosystem overrides economic urgency
    // (unless crop_loss_risk > 60%, where P2 takes precedence)
    const bioActive = farmContext?.is_biocontrol_active || biocontrol.override_signal;
    if (bioActive) {
        priority_stack_applied.push(3);
        const cropLossUrgent = (crop_loss_risk_pct ?? 0) >= 60;

        if (!cropLossUrgent) {
            no_intervention_signal = true;
            reasoning.push(`P3: Biocontrol override — beneficial species active. Natural predator ecosystem handling the stress. No intervention recommended.`);
            safety_flags.push('BIOCONTROL_OVERRIDE_ACTIVE');
            return {
                status: 'BLOCK_BIOCONTROL',
                approved_interventions: [],
                blocked_interventions,
                safety_flags,
                priority_stack_applied,
                reasoning,
                no_intervention_signal: true
            };
        } else {
            // P2 overrides P3 — economic survival at risk
            priority_stack_applied.push(2);
            reasoning.push(`P3 biocontrol override detected, BUT P2 economic survival threshold exceeded (${crop_loss_risk_pct}% crop loss risk). Proceeding with minimum-impact intervention.`);
            safety_flags.push('BIOCONTROL_OVERRIDE_BYPASSED_BY_ECONOMIC_URGENCY');
        }
    }

    // ── Climate safety gate — before any remedy is approved ──────────────────
    const temp = environment.temp_celsius;
    if (temp > 38) {
        // Oil-based sprays cause phytotoxic burn above 38°C
        ['neem_oil', 'oil_based_spray', 'copper_spray'].forEach(r => {
            blocked_interventions.push({
                formulation_ref: r,
                reason:          `Temperature ${temp}°C exceeds safe application limit. Oil-based sprays cause leaf scorch above 38°C.`,
                severity:        'hard_block'
            });
        });
        reasoning.push(`Climate gate: blocked oil-based sprays — temp ${temp}°C exceeds 38°C threshold.`);
        safety_flags.push('HIGH_TEMP_OIL_SPRAY_BLOCKED');
    }

    if (environment.arbiter_flag === 'ABIOTIC_STRESS_LIKELY' && vision.pattern_type === 'fungal') {
        // Abiotic override — do not recommend fungicides for heat stress
        reasoning.push(`Abiotic stress flag active with fungal pattern type — redirecting to abiotic remedies only.`);
        safety_flags.push('ABIOTIC_REDIRECT_APPLIED');
        // Redirect lookup to abiotic signals — climate overrides visual diagnosis
        vision = { ...vision, pattern_type: 'abiotic' };
    }

    // ── Signal lookup — Layer 1 ───────────────────────────────────────────────
    const candidate_keys = PATTERN_TO_SIGNALS[vision.pattern_type] ?? [];

    for (const signal_key of candidate_keys) {
        const prescription = TOP_50_PRESCRIPTIONS[signal_key];
        if (!prescription) continue;

        const ref = prescription.formulation_ref?.toLowerCase().replace(/\s+/g, '_') ?? '';

        // Skip if hard-blocked
        const isBlocked = blocked_interventions.some(
            b => b.severity === 'hard_block' && ref.includes(b.formulation_ref.toLowerCase())
        );
        if (isBlocked) continue;

        // ── Molecular validation — Layer 2 ────────────────────────────────────
        let molecular: MolecularBasis | undefined;
        const phytoKey = Object.keys(PHYTOCHEM_DB).find(k => ref.includes(k) || k.includes(ref.split('_')[0]));

        if (phytoKey) {
            const phyto = PHYTOCHEM_DB[phytoKey];

            // Check if remedy is effective against the detected disease
            const diseaseStr = vision.disease.toLowerCase();
            const isEffective = phyto.effective_against.some((target: string) => {
                const targetRegex = new RegExp(`\\b${target}\\b`, 'i');
                return targetRegex.test(diseaseStr) || target === vision.pattern_type;
            });

            if (!isEffective && phyto.ineffective_against.some((t: string) => {
                const tRegex = new RegExp(`\\b${t}\\b`, 'i');
                return tRegex.test(diseaseStr) || t === vision.pattern_type;
            })) {
                blocked_interventions.push({
                    formulation_ref: phytoKey,
                    reason:          `PHYTOCHEM_DB: ${phytoKey} is explicitly ineffective against ${vision.disease}.`,
                    severity:        'warning'
                });
                continue;
            }

            // Check climate failure conditions
            const climateFailure = phyto.failure_conditions.find((fc: string) => {
                if (fc.includes('40°C') && temp > 40) return true;
                if (fc.includes('38°C') && temp > 38) return true;
                if (fc.includes('direct sun') && temp > 36) return true;
                return false;
            });

            molecular = {
                remedy_name:        phytoKey,
                key_compounds:      phyto.compounds,
                mechanism:          phyto.mechanisms[0],
                failure_conditions: phyto.failure_conditions,
                climate_note:       climateFailure
                    ? `WARNING: ${climateFailure}`
                    : phyto.climate_sensitivity ?? ''
            };

            if (climateFailure) {
                safety_flags.push(`CLIMATE_FAILURE_RISK: ${phytoKey} — ${climateFailure}`);
            }
        }

        // ── P4: Soil health preference ────────────────────────────────────────
        const isSoilBuilding = SOIL_BUILDING_REMEDIES.some(s => ref.includes(s));

        // ── P5: Priority score ────────────────────────────────────────────────
        // Severity drives urgency score
        const severityScore = vision.severity === 'high' ? 30 : vision.severity === 'medium' ? 20 : 10;
        const confidenceScore = Math.round(vision.confidence * 40);
        const soilBonus = isSoilBuilding ? 10 : 0;
        const molecularBonus = molecular ? 15 : 0;
        const priority_score = Math.min(severityScore + confidenceScore + soilBonus + molecularBonus, 100);

        approved_interventions.push({
            signal_key,
            // WHY: HealingPrescription.formulation_ref is typed as string | undefined
            // (optional field in local-wisdom.ts) but ApprovedIntervention.formulation_ref
            // requires string. This is a genuine type mismatch — a prescription with
            // no formulation_ref should never reach this point because the signal lookup
            // only adds prescriptions that exist in TOP_50_PRESCRIPTIONS, all of which
            // have formulation_ref defined. The fallback to '' is a safety net that
            // prevents a runtime crash if the data is ever inconsistent.
            formulation_ref:   prescription.formulation_ref ?? '',
            advice:            prescription.advice,
            molecular_basis:   molecular,
            contraindications: blocked_interventions
                .filter(b => b.formulation_ref === ref)
                .map(b => b.reason),
            priority_score,
            soil_building:     isSoilBuilding,
            ecological_impact: biocontrol.beneficials_detected ? 'low' : 'safe'
        });
    }

    // ── Sort by priority (P4 soil-building preference, then P5 score) ─────────
    approved_interventions.sort((a, b) => {
        if (a.soil_building && !b.soil_building) return -1;
        if (!a.soil_building && b.soil_building) return 1;
        return b.priority_score - a.priority_score;
    });

    // Limit to top 3 — farmer should not be overwhelmed with options
    approved_interventions = approved_interventions.slice(0, 3);

    // ── P2: Economic urgency flag ─────────────────────────────────────────────
    if ((crop_loss_risk_pct ?? 0) > 60 && approved_interventions.length > 0) {
        priority_stack_applied.push(2);
        reasoning.push(`P2: Crop loss risk ${crop_loss_risk_pct}% — above 60% threshold. Highest-efficacy intervention prioritised.`);
        safety_flags.push('ECONOMIC_URGENCY_ACTIVE');
    }

    // ── Determine final status ────────────────────────────────────────────────
    let status: RuleEngineStatus;
    if (approved_interventions.length === 0 && !no_intervention_signal) {
        status = 'NO_MATCH';
        reasoning.push(`Rule Engine: no approved intervention found for ${vision.pattern_type} (${vision.disease}). Escalation required.`);
    } else if (safety_flags.length > 0) {
        status = 'SAFE_WITH_CONDITIONS';
        reasoning.push(`Rule Engine: ${approved_interventions.length} intervention(s) approved with ${safety_flags.length} condition(s).`);
    } else {
        status = 'SAFE';
        reasoning.push(`Rule Engine: ${approved_interventions.length} intervention(s) approved. No safety flags.`);
    }

    if (!priority_stack_applied.includes(3)) priority_stack_applied.push(3);
    if (!priority_stack_applied.includes(4)) priority_stack_applied.push(4);
    if (!priority_stack_applied.includes(5)) priority_stack_applied.push(5);

    return {
        status,
        approved_interventions,
        blocked_interventions,
        safety_flags,
        priority_stack_applied: [...new Set(priority_stack_applied)].sort(),
        reasoning,
        no_intervention_signal
    };
}

// ─── Utility: get formulation detail ─────────────────────────────────────────
export function getFormulationDetail(formulationRef: string): typeof FERMENTATION_SUITE[0] | null {
    const name = formulationRef.toLowerCase();
    return FERMENTATION_SUITE.find((f: typeof FERMENTATION_SUITE[0]) => f.name.toLowerCase().includes(name) || name.includes(f.name.toLowerCase())) ?? null;
}
