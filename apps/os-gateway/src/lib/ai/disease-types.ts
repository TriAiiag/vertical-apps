import { BiocontrolContext } from "./geospatial-cache";
import { ConflictDetectorOutput, SecondaryQuestion } from "./conflict-detector";

export type SoilType = 'RED' | 'BLACK' | 'ALLUVIAL' | 'SANDY';

export interface ArbiterIntervention {
    formulation_ref:    string;
    advice:             string;
    timing?:            string;
    frequency?:         string;
    duration_days?:     number;
    molecular_mechanism?: string;
    preparation_steps?: string;
    ingredients?:       string[];
}

export interface DiseaseAnalysis {
    disease_name:         string;
    confidence:           number;
    urgency:              'low' | 'medium' | 'high';
    suggestion:           string;
    immediate_rescue:     string;
    soil_foundation:      string;
    remedy:               string;
    soil_remedy:          string;
    farmer_message?:      string;
    arbiter_status?:      'RECOMMEND' | 'MONITOR' | 'PROACTIVE_SCOUT' | 'ESCALATE_TO_AGRONOMIST' | 'SECONDARY_INSPECTION_REQUIRED';
    intervention?:        ArbiterIntervention | null;
    recheck_schedule?:    { hours: number; trigger: string } | null;
    source_text?:         string;
    type?:                'spot' | 'sweep' | 'handshake' | 'scan';
    isRecall?:            boolean;
    isCached?:            boolean;
    isVerifiedObservation?: boolean;
    reasoning?:           string;
    isWithinBoundary?:    boolean;
    sourcePlotId?:        string;
    isPurityVerified?:    boolean;
    soilType?:            SoilType;
    low_confidence_flag?: boolean;
    escalate_reason?:     string;
    escalated?:           boolean;
    climate_signature?:   { temp: number; humidity: number; wind: number };
    soil_quality?:        { ph: number; type: string } | null;
    affected_area_pct?:   number;
    model_used?:          string;
    disease_te?:          string;
    immediate_rescue_te?: string;
    biocontrol_context?:  BiocontrolContext | null;
    conflict?:            ConflictDetectorOutput | null;
    secondary_questions?: SecondaryQuestion[] | null;
    isOfflineHonest?:     boolean;
}
