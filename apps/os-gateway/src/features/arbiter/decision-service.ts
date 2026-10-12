import { runBayerRuleEngine } from '@/lib/ai/bayer-rule-engine';
import { FarmContext } from '@/lib/types/farm';
import { ARBITER_PROMPT_VERSION } from '@/lib/config/arbiter-config';

export type DecisionStatus = 
    | 'ESCALATE_TO_AGRONOMIST' 
    | 'MONITOR' 
    | 'RECOMMEND' 
    | 'SECONDARY_INSPECTION_REQUIRED' 
    | 'TRIAGE_ESCALATION'
    | 'BYPASSED_CRITICAL_CONFLICT';

export interface TriageResult {
    status: DecisionStatus;
    response?: any;
    ruleEngineResult?: any;
    isHighSeverity?: boolean;
    resolvedVision?: any;
}

const ARBITER_MESSAGES: Record<string, Record<string, string>> = {
    te: {
        critical_conflict: 'విభేదించే సంకేతాలు గుర్తించబడ్డాయి. మీ స్కాన్ నిపుణుల సమీక్ష కోసం సురక్షితంగా పంపబడింది — జయోన్ టీమ్ ప్రతిరోజూ సమీక్షిస్తుంది.',
        hard_conflict: 'పరస్పర విరుద్ధ సంకేతాలు గుర్తించబడ్డాయి. దయచేసి కొనసాగడానికి ప్రశ్నలకు సమాధానం ఇవ్వండి.',
        no_match: 'మేము మా నిపుణులతో తనిఖీ చేస్తున్నాము. దయచేసి వేచి ఉండండి.',
        monitor: 'సహజ రక్షక కీటకాలు క్రియాశీలంగా ఉన్నాయి. వీటికి 72 గంటల సమయం ఇవ్వండి.',
        severe: 'తీవ్రమైన తెగులు వ్యాప్తి గుర్తించబడింది. సేంద్రీయ నివారణ సరిపోకపోవచ్చు. దయచేసి వెంటనే వ్యవసాయ శాస్త్రవేత్తను సంప్రదించండి.'
    },
    hi: {
        critical_conflict: 'परस्पर विरोधी संकेत मिले हैं। आपका स्कैन विशेषज्ञ समीक्षा के लिए सुरक्षित कर दिया गया है — जयोन टीम रोज़ाना जाँच करती है।',
        hard_conflict: 'विरोधाभासी संकेत मिले हैं। कृपया आगे बढ़ने के लिए प्रश्नों के उत्तर दें।',
        no_match: 'हम विशेषज्ञों से जांच करवा रहे हैं। कृपया प्रतीक्षा करें।',
        monitor: 'प्राकृतिक रक्षक सक्रिय हैं। उन्हें 72 घंटे का समय दें।',
        severe: 'गंभीर संक्रमण का पता चला है। फसल को बचाने के लिए कृपया तुरंत कृषि वैज्ञानिक से संपर्क करें।'
    },
    en: {
        critical_conflict: 'Conflicting signals were detected. Your scan has been saved for expert review — the Jayeone team checks escalated scans daily.',
        hard_conflict: 'Conflicting signals detected. Please answer the questions to proceed.',
        no_match: 'We are checking something with our experts. Please wait.',
        monitor: 'Natural defenders are active. Give them 72 hours.',
        severe: 'Severe infestation detected. Our automated organic remedies may not be sufficient to save your crop. Please escalate to a human agronomist immediately.'
    }
};

function getLocalizedMessage(lang: string | undefined, key: string, fallback: string): string {
    const primaryLang = (lang || 'te').split('-')[0].toLowerCase();
    const dict = ARBITER_MESSAGES[primaryLang] || ARBITER_MESSAGES.te || ARBITER_MESSAGES.en;
    return dict[key] || fallback;
}

export class DecisionService {
    /**
     * Checks for critical conflicts that require immediate human escalation.
     */
    static checkCriticalConflict(conflict: any, vision: any, startTime: number, lang?: string): TriageResult | null {
        if (conflict.conflict_level === 'CRITICAL') {
            return {
                status: 'BYPASSED_CRITICAL_CONFLICT',
                response: {
                    status: 'ESCALATE_TO_AGRONOMIST',
                    confidence: 0,
                    final_diagnosis: vision.disease,
                    diagnosis_basis: 'Conflict score exceeded critical threshold — human review required.',
                    intervention: null,
                    recheck_schedule: { hours: 24, trigger: 'Agronomist review' },
                    farmer_message: getLocalizedMessage(
                        lang,
                        'critical_conflict',
                        'Conflicting signals were detected. Your scan has been saved for expert review — the Jayeone team checks escalated scans daily.'
                    ),
                    arbiter_reasoning: conflict.reasoning,
                    escalation_flag: true,
                    human_review_required: true,
                    rule_engine_status: 'BYPASSED_CRITICAL_CONFLICT',
                    prompt_version: ARBITER_PROMPT_VERSION,
                    latency_ms: Date.now() - startTime
                }
            };
        }
        return null;
    }

    /**
     * Checks for hard conflicts that require secondary inspection.
     */
    static checkHardConflictGate(conflict: any, secondary_answers: any | null, startTime: number, lang?: string): TriageResult | null {
        if (conflict.conflict_level === 'HARD' && !secondary_answers) {
            return {
                status: 'SECONDARY_INSPECTION_REQUIRED',
                response: {
                    status: 'SECONDARY_INSPECTION_REQUIRED',
                    secondary_questions: conflict.secondary_questions,
                    conflict_type: conflict.conflict_type,
                    message: getLocalizedMessage(
                        lang,
                        'hard_conflict',
                        'Conflicting signals detected. Please answer the questions to proceed.'
                    ),
                    prompt_version: ARBITER_PROMPT_VERSION,
                    latency_ms: Date.now() - startTime
                }
            };
        }
        return null;
    }

    /**
     * Resolves vision based on secondary inspection answers.
     */
    static resolveVisionFromAnswers(vision: any, secondary_answers: any | null): any {
        if (!secondary_answers) return vision;
        
        const resolvedVision = { ...vision };
        const answers = Object.values(secondary_answers);
        
        if (answers.includes('ABIOTIC_HEAT_STRESS_CONFIRMED')) {
            resolvedVision.pattern_type = 'abiotic';
            resolvedVision.disease = 'Heat Stress (confirmed)';
        } else if (answers.includes('POWDERY_MILDEW_CONFIRMED')) {
            resolvedVision.pattern_type = 'fungal';
            resolvedVision.disease = 'Powdery Mildew (confirmed)';
        } else if (answers.includes('BIOCONTROL_HOLDING_MONITOR_72H') || answers.includes('BIOCONTROL_HOLDING_MONITOR_48H')) {
            resolvedVision.confidence = Math.min(resolvedVision.confidence, 0.5);
        }
        
        return resolvedVision;
    }

    /**
     * Evaluates the vision and environmental inputs against the Bayer Rule Engine.
     * Handles triage escalations for high-severity cases.
     */
    static evaluateTriage(
        vision: any,
        environment: any,
        biocontrol: any,
        conflict: any,
        farmContext: FarmContext,
        crop_loss_risk_pct: number,
        startTime: number
    ): TriageResult {
        const lang = farmContext.language;
        const ruleEngineResult = runBayerRuleEngine({
            vision,
            environment,
            biocontrol,
            conflict,
            farmContext,
            crop_name: farmContext.crop_name,
            farmer_market: farmContext.market,
            crop_loss_risk_pct
        });

        // 🛡️ NO_MATCH Triage
        if (ruleEngineResult.status === 'NO_MATCH') {
            return {
                status: 'ESCALATE_TO_AGRONOMIST',
                ruleEngineResult,
                response: {
                    status: 'ESCALATE_TO_AGRONOMIST',
                    confidence: 0,
                    final_diagnosis: vision.disease,
                    diagnosis_basis: 'No approved natural intervention found in the Bayer Rule Engine.',
                    intervention: null,
                    recheck_schedule: { hours: 24, trigger: 'Agronomist review' },
                    farmer_message: getLocalizedMessage(
                        lang,
                        'no_match',
                        'We are checking something with our experts. Please wait.'
                    ),
                    arbiter_reasoning: ruleEngineResult.reasoning,
                    escalation_flag: true,
                    human_review_required: true,
                    rule_engine_status: 'NO_MATCH',
                    prompt_version: ARBITER_PROMPT_VERSION,
                    latency_ms: Date.now() - startTime
                }
            };
        }

        // 🛡️ MONITOR Triage (Biocontrol Active)
        if (ruleEngineResult.no_intervention_signal) {
            return {
                status: 'MONITOR',
                ruleEngineResult,
                response: {
                    status: 'MONITOR',
                    confidence: vision.confidence,
                    final_diagnosis: vision.disease,
                    diagnosis_basis: `Biocontrol ecosystem active.`,
                    intervention: null,
                    recheck_schedule: { hours: 72, trigger: 'Check if pest pressure has reduced' },
                    farmer_message: getLocalizedMessage(
                        lang,
                        'monitor',
                        'Natural defenders are active. Give them 72 hours.'
                    ),
                    arbiter_reasoning: ruleEngineResult.reasoning,
                    escalation_flag: false,
                    human_review_required: false,
                    rule_engine_status: 'SAFE',
                    prompt_version: ARBITER_PROMPT_VERSION,
                    latency_ms: Date.now() - startTime
                }
            };
        }

        // 🛡️ High Severity Triage
        const isHighSeverity = vision.severity === 'high' || (vision.affected_area_pct > 30);
        if (isHighSeverity && !farmContext.emergency_override) {
            return {
                status: 'TRIAGE_ESCALATION',
                isHighSeverity: true,
                ruleEngineResult,
                response: {
                    status: 'ESCALATE_TO_AGRONOMIST',
                    confidence: vision.confidence,
                    final_diagnosis: vision.disease,
                    diagnosis_basis: `High infestation detected (${vision.affected_area_pct}% coverage). Bypassing automated organic remedy to prevent total crop loss.`,
                    intervention: null,
                    recheck_schedule: { hours: 12, trigger: 'Urgent field inspection' },
                    farmer_message: getLocalizedMessage(
                        lang,
                        'severe',
                        'Severe infestation detected. Our automated organic remedies may not be sufficient to save your crop. Please escalate to a human agronomist immediately.'
                    ),
                    arbiter_reasoning: `Infestation threshold exceeded: ${vision.affected_area_pct}%. Automatic synthesis blocked for safety.`,
                    escalation_flag: true,
                    human_review_required: true,
                    rule_engine_status: 'TRIAGE_ESCALATION',
                    prompt_version: ARBITER_PROMPT_VERSION,
                    latency_ms: Date.now() - startTime
                }
            };
        }

        return {
            status: 'RECOMMEND',
            ruleEngineResult
        };
    }
}
