import { describe, expect, test, jest, beforeEach } from '@jest/globals';
import { SovereignEnsembleRouter } from './ensemble-router';
import { escalationManager } from './escalation-manager';

jest.mock('./escalation-manager', () => ({
    escalationManager: {
        escalate: jest.fn()
    }
}));

/**
 * PHASE 4.10: Sovereign Stack "Zero-Error" Verification
 * 
 * Testing the Mixture of Experts (MoE) routing logic.
 * The system MUST NEVER guess if confidence is below 85%.
 */

describe('SovereignEnsembleRouter - The Steel Body Test', () => {

    let router: SovereignEnsembleRouter;

    beforeEach(() => {
        router = new SovereignEnsembleRouter();
    });

    test('Should pass when all 3 specialists agree with > 95% confidence', async () => {
        // We override the mocked internal methods to test specific scenarios
        (router as any).queryPathologist = async () => ({ modelId: 'pathologist', confidence: 0.98, diagnosis: "Powdery Mildew", signals: ["White Spots"] });
        (router as any).queryBotanist = async () => ({ modelId: 'botanist', confidence: 0.96, diagnosis: "Vegetative Phase", signals: ["Normal Growth"] });
        (router as any).queryGeologist = async () => ({ modelId: 'geologist', confidence: 0.99, diagnosis: "Black Cotton Soil", signals: ["High Moisture"] });

        const result = await router.routeInference({ mockTensor: true });

        expect(result.status).toBe('SOVEREIGN_VERIFIED');
        expect(result.confidence).toBeGreaterThanOrEqual(0.95);
        expect(result.data?.disease).toBe("Powdery Mildew");
    });

    test('Should trigger Mystery Vault (INCONCLUSIVE) if weighted confidence drops below threshold', async () => {
        (router as any).queryPathologist = async () => ({ modelId: 'pathologist', confidence: 0.50, diagnosis: "Unknown Spotting", signals: ["Blurry Lesion"] });
        (router as any).queryBotanist = async () => ({ modelId: 'botanist', confidence: 0.96, diagnosis: "Vegetative Phase", signals: ["Normal Growth"] });
        (router as any).queryGeologist = async () => ({ modelId: 'geologist', confidence: 0.99, diagnosis: "Black Cotton Soil", signals: ["High Moisture"] });

        // Average of 0.50, 0.96, 0.99 is 0.817 < 0.85 Threshold
        (escalationManager.escalate as jest.Mock).mockResolvedValue({
            tierReachingConsensus: 'TIER_5_FOUNDER',
            diagnosis: "Requires human agronomist review",
            confidence: 0
        });

        const result = await router.routeInference({ mockTensor: true });

        expect(result.status).toBe('INCONCLUSIVE');
        expect(result.confidence).toBeLessThan(0.85);
        expect(result.reasoning).toContain("Inference Ladder");
    });

    test('Should apply 20% Conflict Penalty and trigger Mystery Vault if experts logically disagree', async () => {
        // Pathologist says severe disease, Botanist says "High Vigour"
        (router as any).queryPathologist = async () => ({ modelId: 'pathologist', confidence: 0.98, diagnosis: "Late Blight", signals: ["Necrótic Tissue"] });
        (router as any).queryBotanist = async () => ({ modelId: 'botanist', confidence: 0.97, diagnosis: "Harvest Ready", signals: ["High Vigour"] }); // Paradox
        (router as any).queryGeologist = async () => ({ modelId: 'geologist', confidence: 0.97, diagnosis: "Alluvial Soil", signals: ["Optimal"] });

        (escalationManager.escalate as jest.Mock).mockResolvedValue({
            tierReachingConsensus: 'TIER_5_FOUNDER',
            diagnosis: "Conflict Paradox",
            confidence: 0.773
        });

        const result = await router.routeInference({ mockTensor: true });

        // Base average is 0.973, but penalty of 0.2 drops it to 0.773
        expect(result.status).toBe('INCONCLUSIVE');
        expect(result.confidence).toBeCloseTo(0.773, 2);
    });
});
