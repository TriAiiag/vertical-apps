import { BiocontrolContext } from './geospatial-cache';

export interface VisionExpertOutput {
    disease:         string;
    confidence:      number;          // 0–1
    severity:        'low' | 'medium' | 'high';
    pattern_type:    'fungal' | 'bacterial' | 'viral' | 'pest' | 'abiotic' | 'nutrient' | 'unknown';
    affected_area_pct: number;
    bounding_box?:   { x: number; y: number; w: number; h: number };
}

export interface EarthEngineContext {
    temp_celsius:       number;
    humidity_pct:       number;
    rainfall_mm_14d:    number;
    drought_stress_idx: number;        // 0 = none, 1 = extreme
    ndvi_trend:         'STABLE' | 'DECLINING_SLOW' | 'DECLINING_RAPID' | 'IMPROVING';
    arbiter_flag:
        | 'NORMAL'
        | 'ABIOTIC_STRESS_LIKELY'
        | 'FUNGAL_CONDITIONS_FAVORABLE'
        | 'DROUGHT_STRESS'
        | 'FLOOD_STRESS';
    historical_outbreak?: string | null;
    regional_disease_pressure: 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface ConflictDetectorInput {
    vision:      VisionExpertOutput;
    environment: EarthEngineContext;
    biocontrol:  BiocontrolContext;
    crop_name?:  string;
    farmer_market?: 'IN_smallholder' | 'DE_organic' | 'BR_commercial' | string;
    soil_image?: string | null;
}

export type ConflictLevel = 'NONE' | 'SOFT' | 'HARD' | 'CRITICAL';

export type ConflictType =
    | 'VISION_VS_ENVIRONMENT'
    | 'BIOCONTROL_OVERRIDE'
    | 'LOW_CONFIDENCE_VISION'
    | 'COMPOUND_STRESS'
    | 'PREDICTIVE_RISK'
    | 'NONE';

export interface SecondaryQuestion {
    id:      string;
    prompt:  string;
    options: SecondaryOption[];
    timeout_seconds: number;
}

export interface SecondaryOption {
    label:      string;
    arbiter_mapping: string;
}

export interface ConflictDetectorOutput {
    conflict_score:   number;
    conflict_level:   ConflictLevel;
    conflict_type:    ConflictType;
    routing:
        | 'PROCEED_TO_ARBITER'
        | 'PROCEED_WITH_CAUTION'
        | 'TRIGGER_SECONDARY_INSPECTION'
        | 'ESCALATE_TO_AGRONOMIST';
    caution_note?:    string;
    secondary_questions?: SecondaryQuestion[];
    predictive_alert?:    PredictiveRiskAlert;
    reasoning:        string[];
}

export interface PredictiveRiskAlert {
    type:             'PROACTIVE_SCOUTING' | 'SOFT_WATCH';
    confidence:       'HIGH' | 'MEDIUM' | 'LOW';
    historical_event: string;
    conditions_match_pct: number;
    message:          string;
}
