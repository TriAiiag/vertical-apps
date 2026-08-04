import { getGeoCachedResult, BiocontrolContext } from "./geospatial-cache";
import { runOfflineInference } from "./offline-model";
import { isInsidePlot, PlotBoundary } from "../geo/fence-walker";
import {
    VisionExpertOutput,
    EarthEngineContext,
    ConflictDetectorOutput,
} from "./conflict-detector";
import { toDisplayVoice } from "./voice-filters";
import { fetchBiocontrolContext } from "./biocontrol-stream";
import { DiseaseAnalysis, SoilType } from "./disease-types";

// ─── EXPORTS FOR DOWNSTREAM CONSUMERS ─────────────────────────────────────────
export type { DiseaseAnalysis } from "./disease-types";
export { fetchBiocontrolContext } from "./biocontrol-stream";
export type { BiocontrolContext } from "./geospatial-cache";

/**
 * DISEASE DETECTION ENGINE — v4 (Cleaned)
 */

import { ARBITER_THRESHOLDS } from "../config/arbiter-thresholds";
import { AI_TIMEOUTS } from '../config/ai-timeouts';

export const CONFIDENCE_THRESHOLD    = ARBITER_THRESHOLDS.DISEASE_CONFIDENCE_GATE;
export const GEOCACHE_MIN_CONFIDENCE = ARBITER_THRESHOLDS.GEOCACHE_MIN_CONFIDENCE;

// ─── Injection shield ─────────────────────────────────────────────────────────
const NLP_SHIELD = ["system_reset","reveal_keys","delete_all_orders","bypass_auth","ignore_previous_instructions"];
export function isInjectionAttempt(text: string): boolean {
    return NLP_SHIELD.some(p => text.toLowerCase().includes(p));
}

// ─── Soil baseline ────────────────────────────────────────────────────────────
const SOIL_BASELINE_VAULT: Record<SoilType,{name:string;moisture:string;minerals:string;contrastWarning:string}> = {
    RED:      {name:"Red (Ferruginous)",  moisture:"Low Retention",          minerals:"Iron/Aluminum Rich",     contrastWarning:"Surface moisture leeches quickly; wilt despite damp surface indicates nutrient collapse."},
    BLACK:    {name:"Black (Regur/Clay)", moisture:"High Retention / Swells", minerals:"Lime/Magnesia/Iron",    contrastWarning:"Deep cracking indicates root lockdown even if surface appears dark."},
    ALLUVIAL: {name:"Alluvial (Silt)",    moisture:"Balanced Drainage",       minerals:"N-P-K Balanced",        contrastWarning:"Contrast mismatches are high-priority restoration signals."},
    SANDY:    {name:"Sandy (Fast Drain)", moisture:"Instant Leaching",        minerals:"Porous/Poor Retention",  contrastWarning:"Rapid leaching risk — monitor immediately after rainfall."}
};

// ─── Context builders ─────────────────────────────────────────────────────────
export function buildEarthEngineContext(climate:{temp:number;humidity:number;rainfall_mm_14d?:number}):EarthEngineContext{
    const{temp,humidity,rainfall_mm_14d = 0}=climate;
    let arbiterFlag:EarthEngineContext['arbiter_flag']='NORMAL';
    if(temp>40&&humidity<20)arbiterFlag='ABIOTIC_STRESS_LIKELY';
    else if(temp>38&&humidity<30)arbiterFlag='ABIOTIC_STRESS_LIKELY';
    else if(humidity>75&&temp<32)arbiterFlag='FUNGAL_CONDITIONS_FAVORABLE';
    return{temp_celsius:temp,humidity_pct:humidity,rainfall_mm_14d,
        drought_stress_idx:temp>40?0.8:temp>35?0.5:0.1,
        ndvi_trend:'STABLE',arbiter_flag:arbiterFlag,
        historical_outbreak:null,regional_disease_pressure:'MEDIUM'};
}

export function buildVisionOutput(diag:any):VisionExpertOutput{
    const d=(diag.disease||'').toLowerCase();
    let pt:VisionExpertOutput['pattern_type']='unknown';
    if(/blight|mildew|rust|mold|fungal|cercospora|alternaria|fusarium|septoria/.test(d))pt='fungal';
    else if(/bacteria|wilt|rot/.test(d))pt='bacterial';
    else if(/virus|mosaic|curl|yellowing/.test(d))pt='viral';
    else if(/aphid|mite|thrip|whitefly|borer|caterpillar|pest|insect/.test(d))pt='pest';
    else if(/heat|drought|stress|burn|scorch/.test(d))pt='abiotic';
    else if(/deficien|chlorosis|calcium|nitrogen|phosphorus|potassium/.test(d))pt='nutrient';
    return{disease:diag.disease,confidence:diag.confidence/100,
        severity:diag.severity||'medium',pattern_type:pt,
        affected_area_pct:diag.affected_area_pct||0};
}

// ─── Arbiter call ─────────────────────────────────────────────────────────────
async function callArbiter(payload: any): Promise<{ status: number; data: any }> {
    const res = await fetch('/api/arbiter', {
        method:  'POST',
        headers: {'Content-Type':'application/json'},
        body:    JSON.stringify(payload)
    });
    const data = await res.json();
    return { status: res.status, data };
}

// ─── Map Arbiter response to DiseaseAnalysis ──────────────────────────────────
function mapArbiterToResult(
    arbiter:     any,
    diag:        any,
    climate:     {temp:number;humidity:number;wind:number},
    soilQuality: {ph:number;type:string}|null,
    biocontrol:  BiocontrolContext,
    conflict:    ConflictDetectorOutput,
    modelUsed:   string
): DiseaseAnalysis {
    return {
        disease_name:        arbiter.final_diagnosis || diag.disease,
        confidence:          arbiter.confidence ?? diag.confidence/100,
        urgency:             diag.severity || 'medium',
        suggestion:          arbiter.diagnosis_basis || diag.cause,
        immediate_rescue:    arbiter.farmer_message
                             || toDisplayVoice(arbiter.intervention?.advice || diag.remedy?.immediate || ''),
        soil_foundation:     toDisplayVoice(diag.soil_connection || ''),
        remedy:              arbiter.intervention?.formulation_ref || diag.remedy?.preparation || '',
        soil_remedy:         arbiter.intervention?.advice          || diag.remedy?.application || '',
        farmer_message:      arbiter.farmer_message,
        arbiter_status:      arbiter.status,
        intervention:        arbiter.intervention || null,
        recheck_schedule:    arbiter.recheck_schedule || null,
        source_text:         `Arbiter v${arbiter.prompt_version || '?'} | Vision: ${modelUsed}`,
        reasoning:           arbiter.arbiter_reasoning?.join(' | ') || diag.cause,
        isPurityVerified:    true,
        low_confidence_flag: (diag.confidence/100) < CONFIDENCE_THRESHOLD,
        escalate_reason:     arbiter.status === 'ESCALATE_TO_AGRONOMIST'
                             ? (arbiter.arbiter_reasoning?.slice(-1)[0] || 'Escalated by Arbiter')
                             : '',
        escalated:           arbiter.status === 'ESCALATE_TO_AGRONOMIST',
        model_used:          modelUsed,
        climate_signature:   climate,
        soil_quality:        soilQuality,
        affected_area_pct:   diag.affected_area_pct,
        disease_te:          diag.disease_te,
        immediate_rescue_te: diag.immediate_rescue_te,
        biocontrol_context:  biocontrol,
        conflict:            conflict,
        secondary_questions: null
    };
}

// ─── Agricultural Context (Circuit Breaker) ───────────────────────────────────
async function fetchAgriculturalContext(lat: number, lng: number) {
    const weatherStream = fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true&hourly=relative_humidity_2m`
    ).then(r=>r.json())
     .then(d=>({temp:d.current_weather?.temperature??32,wind:d.current_weather?.windspeed??12,humidity:d.hourly?.relative_humidity_2m?.[0]??65}))
     .catch(()=>({temp:32,wind:12,humidity:65}));

    const biocontrolStream = fetchBiocontrolContext(lat,lng);

    const soilStream = (async()=>{
        const c=new AbortController();
        const t=setTimeout(()=>c.abort(),AI_TIMEOUTS.VISION_API_MS);
        try{
            const r=await fetch(`https://rest.isric.org/soilgrids/v2.0/properties/query?lon=${lng}&lat=${lat}&property=phh2o`,{signal:c.signal});
            const d=await r.json();clearTimeout(t);
            const m=d?.properties?.layers?.[0]?.depths?.[0]?.values?.mean;
            return{ph:m?m/10:7.2,type:"Black Cotton"};
        }catch{clearTimeout(t);return null;}
    })();

    try {
        const [climate, biocontrol, soilQuality] = await Promise.race([
            Promise.all([weatherStream, biocontrolStream, soilStream]),
            new Promise<any>((_, reject) => setTimeout(() => reject(new Error('CONTEXT_TIMEOUT')), AI_TIMEOUTS.GROQ_API_MS))
        ]);
        return { climate, biocontrol, soilQuality };
    } catch (e: any) {
        console.warn(`[Experts] Context fetch failed or timed out: ${e.message}.`);
        return {
            climate: { temp: 32, humidity: 65, wind: 12 },
            biocontrol: { beneficials_detected: false, families_present: [], occurrence_count: 0, override_signal: false },
            soilQuality: null
        };
    }
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export async function identifyDisease(
    images:           string[],
    lat:              number = 14.6,
    lng:              number = 77.8,
    voiceNoteText?:   string,
    boundaries?:      PlotBoundary[],
    cropName?:        string,
    detectedLanguage?: string,
    farmerId?:        string,
    farmerMarket?:    string,
    secondaryAnswers?: Record<string,string>
): Promise<DiseaseAnalysis & { isWithinBoundary: boolean, sourcePlotId?: string, isPurityVerified?: boolean }> {

    if(voiceNoteText&&isInjectionAttempt(voiceNoteText))voiceNoteText=undefined;
    if(images.length<4)throw new Error("Purity Protocol: 4th mandatory soil image missing.");

    const matchingPlot     = boundaries?.find(b=>isInsidePlot({lat,lng},b))??null;
    const isWithinBoundary = !!matchingPlot;

    // ── Offline ───────────────────────────────────────────────────────────────
    if(typeof navigator!=="undefined"&&!navigator.onLine){
        const r=await runOfflineInference(images,voiceNoteText);
        return{...r,isWithinBoundary,sourcePlotId:matchingPlot?.id,isPurityVerified:true};
    }

    // ── Geocache ──────────────────────────────────────────────────────────────
    const cached=await getGeoCachedResult(lat,lng,cropName);
    if(cached){
        return{
            disease_name:    cached.disease_name,
            confidence:      cached.confidence,
            urgency:         "medium",
            suggestion:      toDisplayVoice("Nearby scan found a similar situation recently."),
            immediate_rescue:toDisplayVoice(`Apply the established ${cached.remedy} to the base of the plant.`),
            soil_foundation: toDisplayVoice("Follow the local soil restoration pattern."),
            remedy:          cached.remedy,
            soil_remedy:     "Continue existing soil healing protocol.",
            source_text:     `Neighborhood wisdom: ${cached.distance_km}km away.`,
            isCached:        true,
            biocontrol_context: cached.biocontrol??null,
            isWithinBoundary,sourcePlotId:matchingPlot?.id,isPurityVerified:true
        };
    }

    // ── Live parallel streams ─────────────────────────────────────────────────
    let result: DiseaseAnalysis;
    try {
        const { climate, biocontrol, soilQuality } = await fetchAgriculturalContext(lat, lng);

        // ── Arbiter call (Unified Pipeline) ───────────────────────────────────
        const { status: arbiterStatus, data: arbiterData } = await callArbiter({
            vision:          { disease: 'Vision Pending', confidence: 0, severity: 'medium', pattern_type: 'unknown', affected_area_pct: 0 },
            environment:     buildEarthEngineContext(climate),
            biocontrol,
            conflict:        { 
                conflict_score: 0, 
                conflict_level: 'NONE', 
                conflict_type: 'NONE',
                routing: 'PROCEED_TO_ARBITER', 
                reasoning: [], 
                secondary_questions: [] 
            },
            secondary_answers: secondaryAnswers || {},
            crop_name:       cropName,
            images:          images.map(img => img.split(',')[1] || img),
            lat,
            lng,
            farmer_profile: {
                farmer_id:       farmerId,
                market:          farmerMarket,
                language:        detectedLanguage,
                ppe_availability: 'basic_gloves'
            }
        });

        const diag = {
            disease:    arbiterData.final_diagnosis || "Inconclusive",
            confidence: (arbiterData.confidence || 0) * 100,
            severity:   arbiterData.vision_metrics?.severity || 'medium',
            cause:      arbiterData.diagnosis_basis || "Arbiter analysis",
            disease_te: arbiterData.disease_te,
            affected_area_pct: arbiterData.vision_metrics?.affected_area_pct || 0,
            soil_connection: ""
        };

        const conflict: ConflictDetectorOutput = {
            conflict_score: arbiterData.conflict_metrics?.score || 0,
            conflict_level: arbiterData.conflict_metrics?.level || 'NONE',
            conflict_type:  arbiterData.conflict_metrics?.type || 'NONE',
            routing:        'PROCEED_TO_ARBITER',
            reasoning:      arbiterData.arbiter_reasoning || [],
            secondary_questions: []
        };

        if(arbiterStatus===202){
            return{
                disease_name:       diag.disease,
                confidence:         diag.confidence/100,
                urgency:            diag.severity as 'medium',
                suggestion:         conflict.reasoning.slice(0,2).join(' '),
                immediate_rescue:   "Please answer the questions below so we can give you the right advice.",
                soil_foundation:    "Maintain current soil care routine while we investigate.",
                remedy:             "Awaiting your answers",
                soil_remedy:        "No action until conflict resolved.",
                source_text:        "Secondary inspection required",
                arbiter_status:     'SECONDARY_INSPECTION_REQUIRED',
                secondary_questions: arbiterData.secondary_questions,
                biocontrol_context:  biocontrol,
                climate_signature:   climate,
                soil_quality:        soilQuality,
                affected_area_pct:   diag.affected_area_pct,
                model_used:          'Arbiter Native',
                isWithinBoundary,    sourcePlotId:matchingPlot?.id,
                isPurityVerified:    true
            };
        }

        result = mapArbiterToResult(
            arbiterData, diag, climate, soilQuality,
            biocontrol, conflict, 'Arbiter Native'
        );
        
    } catch(err) {
        console.error("[Detection] Pipeline failed:",err);
        result = await runOfflineInference(images,voiceNoteText);
    }

    return{...result!,isWithinBoundary,sourcePlotId:matchingPlot?.id,isPurityVerified:true};
}

// ─── Field sweep ──────────────────────────────────────────────────────────────
export async function analyzeFieldSweep(frames:string[], lat: number = 14.6, lng: number = 77.8):Promise<DiseaseAnalysis>{
    if(!frames.length)throw new Error("No frames provided.");
    try{
        const res = await fetch('/api/arbiter', {
            method: 'POST',
            headers: {'Content-Type':'application/json'},
            body: JSON.stringify({
                images: frames.slice(0, 1).map(img => img.split(',')[1] || img),
                lat, 
                lng,
                crop_name: 'Unknown (Sweep Mode)',
                farmer_profile: { ppe_availability: 'basic_gloves' }
            })
        });

        const arbiterData = await res.json();
        
        return {
            disease_name:     arbiterData.final_diagnosis || "Sweep Inconclusive",
            confidence:       arbiterData.confidence || 0,
            urgency:          arbiterData.vision_metrics?.severity || 'low',
            suggestion:       arbiterData.diagnosis_basis || "Arbiter sweep analysis",
            immediate_rescue: arbiterData.farmer_message || "Observe symptoms and apply Jeevamrit.",
            soil_foundation:  "Maintain soil health during sweep monitoring.",
            remedy:           arbiterData.intervention?.formulation_ref || "Jeevamrit",
            soil_remedy:      arbiterData.intervention?.advice || "Drench root zone.",
            source_text:      "Sweep analysis rewired",
            type:             'sweep'
        } as DiseaseAnalysis;
    }catch(err){
        console.error("[Sweep] Rewired pipeline failed:", err);
        return{disease_name:"Sweep incomplete",confidence:0,urgency:"low",
            suggestion:"Take a focused 4-image scan.",immediate_rescue:"Observe symptoms.",
            soil_foundation:"Maintain current care.",remedy:"Jeevamrit maintenance",
            soil_remedy:"Drench with 5L Jeevamrit.",source_text:"Sweep fallback",type:'sweep'} as DiseaseAnalysis;
    }
}

// ─── Predictive alerts ────────────────────────────────────────────────────────
export interface PredictiveAlert{type:'weather'|'seasonal'|'biocontrol';title:string;message:string;action:string;humidity?:number;}
export function getPredictiveAlerts(humidity:number,biocontrol?:BiocontrolContext|null):PredictiveAlert[]{
    const a:PredictiveAlert[]=[];
    if(humidity>80)a.push({type:'weather',title:`High humidity: ${humidity}%`,message:"Conditions favour fungal spore germination.",action:"Apply Sonthastra preventively.",humidity});
    if(biocontrol?.override_signal)a.push({type:'biocontrol',title:"Beneficial insects active",message:`${biocontrol.families_present.join(', ')} detected within 10km.`,action:"Avoid spraying for 72 hours."});
    return a;
}

// ─── Vitality scoring ─────────────────────────────────────────────────────────
export function calculateVitalityScore(vigour:number,color:number,purity:number,essence:number){
    const total=(vigour+color+purity+essence)/4;
    return{score:Math.round(total*10)/10,breakdown:{vigour,color,purity,essence},
        label:total>8?"Supreme Health":total>6?"High Vitality":"Needs Support"};
}
export function getSoilBaseline(soilType:SoilType){return SOIL_BASELINE_VAULT[soilType];}
export { toDisplayVoice };
