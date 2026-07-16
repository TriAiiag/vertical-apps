import { ConflictType, VisionExpertOutput, EarthEngineContext, SecondaryQuestion } from "./conflict-types";

export function buildSecondaryQuestions(
    conflictType: ConflictType,
    vision:       VisionExpertOutput,
    env:          EarthEngineContext
): SecondaryQuestion[] {
    if (conflictType === 'VISION_VS_ENVIRONMENT' && vision.pattern_type === 'fungal') {
        return [
            {
                id: 'Q1_SUN_SIDE',
                prompt: 'Is the leaf damage only on the side facing the sun?',
                timeout_seconds: 15,
                options: [
                    { label: 'Yes — only on the sun-facing side', arbiter_mapping: 'ABIOTIC_HEAT_STRESS_CONFIRMED' },
                    { label: 'No — damage is all around the leaf',  arbiter_mapping: 'PATHOGEN_POSSIBLE' }
                ]
            },
            {
                id: 'Q2_SPOT_RING',
                prompt: 'Do the spots have a yellow ring around them?',
                timeout_seconds: 15,
                options: [
                    { label: 'Yes — yellow ring visible',   arbiter_mapping: 'FUNGAL_HALO_PATTERN_CONFIRMED' },
                    { label: 'No — just brown or black',    arbiter_mapping: 'BACTERIAL_OR_ABIOTIC' }
                ]
            },
            {
                id: 'Q3_TEXTURE',
                prompt: 'Touch the spot gently — is it raised and powdery, or flat and wet?',
                timeout_seconds: 15,
                options: [
                    { label: 'Raised and powdery',  arbiter_mapping: 'POWDERY_MILDEW_CONFIRMED' },
                    { label: 'Flat and wet',         arbiter_mapping: 'BACTERIAL_BLIGHT_SUSPECTED' },
                    { label: 'Neither / unsure',     arbiter_mapping: 'ESCALATE_TO_AGRONOMIST' }
                ]
            }
        ];
    }

    if (conflictType === 'BIOCONTROL_OVERRIDE') {
        return [
            {
                id: 'Q1_DAMAGE_SPREAD',
                prompt: 'Is the pest damage spreading — more leaves affected than yesterday?',
                timeout_seconds: 20,
                options: [
                    { label: 'Yes — spreading quickly', arbiter_mapping: 'INTERVENTION_JUSTIFIED' },
                    { label: 'No — same as before',     arbiter_mapping: 'BIOCONTROL_HOLDING_MONITOR_72H' },
                    { label: 'Not sure',                 arbiter_mapping: 'BIOCONTROL_HOLDING_MONITOR_48H' }
                ]
            },
            {
                id: 'Q2_PREDATORS_ACTIVE',
                prompt: 'Can you see any ladybugs, small wasps, or flying insects near the damage?',
                timeout_seconds: 20,
                options: [
                    { label: 'Yes — I can see them',    arbiter_mapping: 'BIOCONTROL_ACTIVE_NO_SPRAY' },
                    { label: 'No — cannot find any',    arbiter_mapping: 'BIOCONTROL_UNCERTAIN' }
                ]
            }
        ];
    }

    if (conflictType === 'LOW_CONFIDENCE_VISION') {
        return [
            {
                id: 'Q1_HOW_LONG',
                prompt: 'How long have you noticed this on the plant?',
                timeout_seconds: 15,
                options: [
                    { label: 'Just today',        arbiter_mapping: 'ACUTE_ONSET' },
                    { label: '2–5 days',           arbiter_mapping: 'SUBACUTE_PROGRESSION' },
                    { label: 'More than a week',   arbiter_mapping: 'CHRONIC_SLOW_PROGRESSION' }
                ]
            },
            {
                id: 'Q2_OTHER_PLANTS',
                prompt: 'Are other plants nearby showing the same signs?',
                timeout_seconds: 15,
                options: [
                    { label: 'Yes — multiple plants affected',  arbiter_mapping: 'SYSTEMIC_SPREAD_LIKELY' },
                    { label: 'No — only this one plant',         arbiter_mapping: 'ISOLATED_LOCALISED' }
                ]
            }
        ];
    }

    return [
        {
            id: 'Q1_RECENT_CHANGE',
            prompt: 'Has anything changed recently — new fertiliser, unusual weather, flooding?',
            timeout_seconds: 20,
            options: [
                { label: 'Yes — something changed',   arbiter_mapping: 'RECENT_CHANGE_NOTED' },
                { label: 'No — everything as normal', arbiter_mapping: 'NO_RECENT_CHANGE' }
            ]
        }
    ];
}
