import { runBayerRuleEngine, RuleEngineInput } from './bayer-rule-engine';
import { VisionExpertOutput, EarthEngineContext, ConflictDetectorOutput } from './conflict-detector';
import { BiocontrolContext } from './geospatial-cache';
import { FarmContext } from '../types/farm';

describe('Bayer Rule Engine - 11 Commandments Gating', () => {
    const mockVision: VisionExpertOutput = {
        disease: 'Fungal Spot',
        confidence: 0.9,
        severity: 'high',
        pattern_type: 'fungal',
        affected_area_pct: 20
    };

    const mockEnv: EarthEngineContext = {
        temp_celsius: 25,
        humidity_pct: 60,
        rainfall_mm_14d: 10,
        drought_stress_idx: 0.1,
        ndvi_trend: 'STABLE',
        arbiter_flag: 'NORMAL',
        regional_disease_pressure: 'LOW'
    };

    const mockBio: BiocontrolContext = {
        beneficials_detected: false,
        families_present: [],
        occurrence_count: 0,
        override_signal: false
    };

    const mockConflict: ConflictDetectorOutput = {
        conflict_score: 0,
        conflict_level: 'NONE',
        conflict_type: 'NONE',
        routing: 'PROCEED_TO_ARBITER',
        reasoning: []
    };

    const baseContext: FarmContext = {
        lat: 0, lng: 0,
        ppe_availability: 'full_set',
        heat_stress_index: 0,
        is_biocontrol_active: false,
        emergency_override: false
    };

    test('PPE Gating: Block copper/sulfur if ppe_availability is none', () => {
        const input: RuleEngineInput = {
            vision: mockVision,
            environment: mockEnv,
            biocontrol: mockBio,
            conflict: mockConflict,
            farmContext: { ...baseContext, ppe_availability: 'none' },
            crop_loss_risk_pct: 10
        };

        const result = runBayerRuleEngine(input);
        const hasBlocked = result.blocked_interventions.some(b => 
            b.formulation_ref === 'copper_spray' || b.formulation_ref === 'sulfur_dust'
        );
        expect(hasBlocked).toBe(true);
        expect(result.safety_flags).toContain('PPE_REQUIRED_REMEDIES_BLOCKED');
    });

    test('Heat Stress: Block oil-based if heat_stress_index > 0.8', () => {
        const input: RuleEngineInput = {
            vision: mockVision,
            environment: { ...mockEnv, temp_celsius: 40 },
            biocontrol: mockBio,
            conflict: mockConflict,
            farmContext: { ...baseContext, heat_stress_index: 0.9 },
            crop_loss_risk_pct: 10
        };

        const result = runBayerRuleEngine(input);
        const hasBlocked = result.blocked_interventions.some(b => 
            b.formulation_ref === 'neem_oil' || b.formulation_ref === 'oil_based_spray'
        );
        expect(hasBlocked).toBe(true);
        expect(result.safety_flags).toContain('HEAT_STRESS_OIL_BLOCK_ACTIVE');
    });

    test('Biocontrol Override: Block if is_biocontrol_active=true and crop_loss < 60', () => {
        const input: RuleEngineInput = {
            vision: { ...mockVision, pattern_type: 'pest' },
            environment: mockEnv,
            biocontrol: mockBio,
            conflict: mockConflict,
            farmContext: { ...baseContext, is_biocontrol_active: true },
            crop_loss_risk_pct: 30
        };

        const result = runBayerRuleEngine(input);
        expect(result.status).toBe('BLOCK_BIOCONTROL');
        expect(result.no_intervention_signal).toBe(true);
    });

    test('Economic Urgency: Bypass Biocontrol if crop_loss >= 60', () => {
        const input: RuleEngineInput = {
            vision: { ...mockVision, pattern_type: 'pest' },
            environment: mockEnv,
            biocontrol: mockBio,
            conflict: mockConflict,
            farmContext: { ...baseContext, is_biocontrol_active: true },
            crop_loss_risk_pct: 65
        };

        const result = runBayerRuleEngine(input);
        expect(result.status).not.toBe('BLOCK_BIOCONTROL');
        expect(result.safety_flags).toContain('BIOCONTROL_OVERRIDE_BYPASSED_BY_ECONOMIC_URGENCY');
    });

    test('Emergency Override: Status must be EMERGENCY_PROCEED', () => {
        const input: RuleEngineInput = {
            vision: mockVision,
            environment: mockEnv,
            biocontrol: mockBio,
            conflict: mockConflict,
            farmContext: { ...baseContext, emergency_override: true },
            crop_loss_risk_pct: 10
        };

        const result = runBayerRuleEngine(input);
        expect(result.status).toBe('EMERGENCY_PROCEED');
        expect(result.safety_flags).toContain('EMERGENCY_OVERRIDE_ACTIVE');
    });
});
