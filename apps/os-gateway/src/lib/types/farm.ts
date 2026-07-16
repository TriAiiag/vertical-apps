/**
 * FARM CONTEXT ABSTRACTION
 * 
 * Centralized interface for environmental and safety signals
 * used by the Bayer Rule Engine and Arbiter.
 */

export interface FarmContext {
    lat:                number;
    lng:                number;
    crop_name?:         string;
    farmer_id?:         string;
    market?:            string;
    language?:          string;
    ppe_availability:   'none' | 'basic_gloves' | 'respiratory_mask' | 'full_set';
    heat_stress_index?: number; // 0-1
    is_biocontrol_active: boolean;
    emergency_override:  boolean;
}

export interface RuleEngineInput {
    diagnosis:          string;
    confidence:         number;
    severity:           'low' | 'medium' | 'high';
    context:            FarmContext;
    formulation_ref?:   string;
}

export interface RuleEngineOutput {
    status:             'PROCEED' | 'BLOCK_SAFETY' | 'BLOCK_BIOCONTROL' | 'EMERGENCY_PROCEED';
    safety_flags:       string[];
    remedy_override?:   string | null;
    reasoning:          string[];
}
