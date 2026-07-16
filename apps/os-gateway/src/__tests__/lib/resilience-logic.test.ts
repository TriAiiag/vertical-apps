/**
 * Test Suite: resilience-logic
 * Source: src/lib/resilience-logic.ts
 */
import { ResilienceLogic, ResilienceStatus } from '@/lib/resilience-logic';

describe('ResilienceLogic', () => {
    describe('getResilienceStatus', () => {
        it('returns Heat stress when temp > 40', () => {
            const status = ResilienceLogic.getResilienceStatus(14.0, 77.0, 42, 40);
            expect(status.isStressed).toBe(true);
            expect(status.stressType).toBe('Heat');
            expect(status.resilienceMultiplier).toBe(1.25);
            expect(status.tierTag).toBe('RESILIENT');
        });

        it('returns Monsoon stress when humidity > 85', () => {
            const status = ResilienceLogic.getResilienceStatus(14.0, 77.0, 35, 90);
            expect(status.isStressed).toBe(true);
            expect(status.stressType).toBe('Monsoon');
            expect(status.resilienceMultiplier).toBe(1.15);
            expect(status.tierTag).toBe('RESILIENT');
        });

        it('returns no stress at normal conditions', () => {
            const status = ResilienceLogic.getResilienceStatus(14.0, 77.0, 30, 60);
            expect(status.isStressed).toBe(false);
            expect(status.stressType).toBeUndefined();
            expect(status.resilienceMultiplier).toBe(1.0);
            expect(status.tierTag).toBe('HERITAGE_DAILY');
        });

        it('prioritizes Heat stress over Monsoon stress when both thresholds are met', () => {
            // Extreme weather: temp > 40 AND humidity > 85
            const status = ResilienceLogic.getResilienceStatus(14.0, 77.0, 45, 95);
            expect(status.isStressed).toBe(true);
            expect(status.stressType).toBe('Heat'); // Heat is evaluated first in source
            expect(status.resilienceMultiplier).toBe(1.25);
        });
    });

    describe('applyResiliencePivot', () => {
        const mockProduct = {
            id: 'prod-1',
            name: 'Tomato',
            price: 100,
            teamPrice: 80,
            tier: 'HERITAGE_DAILY'
        };

        it('multiplies prices correctly and adds dehydration flag under heat stress', () => {
            const status: ResilienceStatus = {
                isStressed: true,
                stressType: 'Heat',
                resilienceMultiplier: 1.25,
                pitch: 'Heat-Resilient',
                tierTag: 'RESILIENT'
            };

            const updated = ResilienceLogic.applyResiliencePivot(mockProduct, status);
            expect(updated.price).toBe(125); // 100 * 1.25
            expect(updated.teamPrice).toBe(100); // 80 * 1.25
            expect(updated.isDehydrated).toBe(true);
            expect(updated.nutrientPitch).toBe('Heat-Resilient');
            expect(updated.tier).toBe('RESILIENT');
        });

        it('multiplies prices correctly under monsoon stress', () => {
            const status: ResilienceStatus = {
                isStressed: true,
                stressType: 'Monsoon',
                resilienceMultiplier: 1.15,
                pitch: 'Fungal-Resistant',
                tierTag: 'RESILIENT'
            };

            const updated = ResilienceLogic.applyResiliencePivot(mockProduct, status);
            expect(updated.price).toBe(115); // 100 * 1.15
            expect(updated.teamPrice).toBe(92); // 80 * 1.15
            expect(updated.isDehydrated).toBe(true);
            expect(updated.tier).toBe('RESILIENT');
        });

        it('returns product unchanged when not stressed', () => {
            const status: ResilienceStatus = {
                isStressed: false,
                resilienceMultiplier: 1.0,
                pitch: 'Standard',
                tierTag: 'HERITAGE_DAILY'
            };

            const updated = ResilienceLogic.applyResiliencePivot(mockProduct, status);
            expect(updated.price).toBe(100);
            expect(updated.teamPrice).toBe(80);
            expect(updated.isDehydrated).toBeUndefined();
            expect(updated.tier).toBe('HERITAGE_DAILY');
        });
    });
});
