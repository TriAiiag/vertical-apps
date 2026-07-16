import { runBayerRuleEngine } from '../src/lib/ai/bayer-rule-engine';
import { VisionExpertOutput, EarthEngineContext, ConflictDetectorOutput } from '../src/lib/ai/conflict-detector';
import { BiocontrolContext } from '../src/lib/ai/geospatial-cache';
import { FarmContext } from '../src/lib/types/farm';

async function verifyRuleEngine() {
    console.warn('--- Bayer Rule Engine Verification ---');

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

    // Test 1: PPE Gating
    console.warn('\n[Test 1] PPE Gating:');
    const res1 = runBayerRuleEngine({
        vision: mockVision,
        environment: mockEnv,
        biocontrol: mockBio,
        conflict: mockConflict,
        farmContext: { ...baseContext, ppe_availability: 'none' },
        crop_loss_risk_pct: 10
    });
    const hasBlockedPPE = res1.blocked_interventions.some(b => b.formulation_ref === 'copper_spray');
    console.warn(hasBlockedPPE && res1.safety_flags.includes('PPE_REQUIRED_REMEDIES_BLOCKED') ? '✅ PASS' : '❌ FAIL');

    // Test 2: Heat Stress
    console.warn('\n[Test 2] Heat Stress:');
    const res2 = runBayerRuleEngine({
        vision: mockVision,
        environment: { ...mockEnv, temp_celsius: 40 },
        biocontrol: mockBio,
        conflict: mockConflict,
        farmContext: { ...baseContext, heat_stress_index: 0.9 },
        crop_loss_risk_pct: 10
    });
    const hasBlockedHeat = res2.blocked_interventions.some(b => b.formulation_ref === 'neem_oil');
    console.warn(hasBlockedHeat && res2.safety_flags.includes('HEAT_STRESS_OIL_BLOCK_ACTIVE') ? '✅ PASS' : '❌ FAIL');

    // Test 3: Biocontrol Override
    console.warn('\n[Test 3] Biocontrol Override:');
    const res3 = runBayerRuleEngine({
        vision: { ...mockVision, pattern_type: 'pest' },
        environment: mockEnv,
        biocontrol: mockBio,
        conflict: mockConflict,
        farmContext: { ...baseContext, is_biocontrol_active: true },
        crop_loss_risk_pct: 30
    });
    console.warn(res3.status === 'BLOCK_BIOCONTROL' ? '✅ PASS' : '❌ FAIL');

    // Test 4: Emergency Override
    console.warn('\n[Test 4] Emergency Override:');
    const res4 = runBayerRuleEngine({
        vision: mockVision,
        environment: mockEnv,
        biocontrol: mockBio,
        conflict: mockConflict,
        farmContext: { ...baseContext, emergency_override: true },
        crop_loss_risk_pct: 10
    });
    console.warn(res4.status === 'EMERGENCY_PROCEED' ? '✅ PASS' : '❌ FAIL');
}

verifyRuleEngine();
