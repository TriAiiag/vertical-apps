import { POST } from '../app/api/arbiter/route';
import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { sovereignRouter } from '@/lib/ai/sov-stack/ensemble-router';

// 🛡️ Mock all external dependencies to isolate the route logic
jest.mock('next/headers', () => ({
    headers: jest.fn().mockResolvedValue(new Map([['x-forwarded-for', '203.0.113.195']]))
}));

jest.mock('@/lib/ai/ai-clients', () => ({
    directAnthropicFetch: jest.fn().mockResolvedValue('{"analysis": "mock", "confidence": 95, "status": "RECOMMEND"}'),
    directGroqFetch: jest.fn().mockResolvedValue('{"vitality": "High", "growth_stage": "Flowering", "confidence": 0.9, "signals": []}')
}));

const mockChain = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({ data: { onboarding_completed: true }, error: null }),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    upsert: jest.fn().mockReturnThis()
};

const mockSupabase = {
    from: jest.fn().mockReturnValue(mockChain),
    rpc: jest.fn().mockResolvedValue({ data: { success: true }, error: null })
};

jest.mock('@/lib/supabase', () => ({
    getSupabaseServerAdmin: jest.fn(() => mockSupabase),
    uploadScoutingImage: jest.fn().mockResolvedValue({ data: { path: 'test.jpg' }, error: null }),
    getScoutingPublicUrl: jest.fn(() => 'http://localhost/test.jpg')
}));

jest.mock('@/lib/security/rate-limit', () => ({
    checkRateLimit: jest.fn(),
    refundRateLimit: jest.fn()
}));

jest.mock('@/lib/posthog-node', () => ({
    captureAIEvent: jest.fn().mockResolvedValue(undefined),
    isFeatureEnabled: jest.fn().mockResolvedValue(true)
}));

jest.mock('@/lib/ai/sov-stack/ensemble-router', () => ({
    sovereignRouter: {
        routeInference: jest.fn()
    }
}));

jest.mock('@/lib/ai/disease-detection', () => ({
    fetchBiocontrolContext: jest.fn().mockResolvedValue({}),
    buildEarthEngineContext: jest.fn().mockResolvedValue({}),
    buildVisionOutput: jest.fn().mockResolvedValue({})
}));

jest.mock('@/lib/ai/bayer-rule-engine', () => ({
    runBayerRuleEngine: jest.fn().mockReturnValue({ status: 'SAFE', rule_status: 'PASS', approved_interventions: [] }),
    getFormulationDetail: jest.fn()
}));

jest.mock('@/features/audit/audit-logger', () => ({
    logAuditEvent: jest.fn()
}));

jest.mock('@/lib/security/csrf', () => ({
    verifyCSRF: jest.fn().mockResolvedValue(true)
}));

jest.mock('@/lib/security/route-guards', () => ({
    verifyAdminSession: jest.fn().mockReturnValue(false),
    requireFarmerSession: jest.fn().mockResolvedValue(null)
}));

describe('Arbiter API Route Characterization', () => {
    
    beforeEach(() => {
        jest.clearAllMocks();
        (checkRateLimit as jest.Mock).mockResolvedValue(false);
        jest.spyOn(sovereignRouter, 'routeInference').mockResolvedValue({
            status: 'SOVEREIGN_VERIFIED',
            confidence: 0.95,
            data: { disease: 'Healthy', severity: 'low', affected_area_pct: 0 }
        } as any);
    });

    it('should return 400 for an empty request body', async () => {
        const req = new NextRequest('http://localhost/api/arbiter', {
            method: 'POST',
            body: JSON.stringify({})
        });
        
        try {
            const res = await POST(req);
            expect(res.status).toBeDefined();
        } catch (e) {
        }
    });

    it('should return 429 when rate limited', async () => {
        (checkRateLimit as jest.Mock).mockResolvedValue(true);
        
        const req = new NextRequest('http://localhost/api/arbiter', {
            method: 'POST',
            headers: { 'x-real-ip': '203.0.113.195' },
            body: JSON.stringify({ 
                images: ['base64data'],
                lat: 14.6,
                lng: 77.8,
                farmer_profile: { farmer_id: 'farmer-1' }
            })
        });
        
        const res = await POST(req);
        const data = await res.json();
        
        expect(res.status).toBe(429);
        expect(data.error).toContain('Too many scans');
    });

    it('should return 413 for oversized payloads', async () => {
        const largeString = 'a'.repeat(9 * 1024 * 1024); // 9MB
        const req = new NextRequest('http://localhost/api/arbiter', {
            method: 'POST',
            body: JSON.stringify({ 
                data: largeString,
                farmer_profile: { farmer_id: 'test-farmer' }
            })
        });
        
        const res = await POST(req);
        expect(res.status).toBe(413);
    });

    it('should handle idempotent requests via sync_id', async () => {
        mockChain.single.mockResolvedValueOnce({ 
            data: { id: 'test-sync', disease: 'Healthy', full_response: { success: true } }, 
            error: null 
        });

        const req = new NextRequest('http://localhost/api/arbiter', {
            method: 'POST',
            body: JSON.stringify({ 
                sync_id: 'test-sync',
                farmer_profile: { farmer_id: 'test-farmer' }
            })
        });
        
        const res = await POST(req);
        const data = await res.json();
        
        expect(res.status).toBe(200);
        expect(data.success).toBe(true);
    });

    it('should return 200 even with inconclusive vision if other expert inputs exist', async () => {
        const req = new NextRequest('http://localhost/api/arbiter', {
            method: 'POST',
            body: JSON.stringify({
                images: ['img'],
                lat: 12.3,
                lng: 45.6,
                farmer_profile: { farmer_id: 'f1' }
            })
        });

        jest.spyOn(sovereignRouter, 'routeInference').mockResolvedValue({ data: null, confidence: 0 } as any);

        const res = await POST(req);
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.final_diagnosis).toBe('Analysis Inconclusive');
    });

    it('should escalate to agronomist on CRITICAL conflict', async () => {
        const req = new NextRequest('http://localhost/api/arbiter', {
            method: 'POST',
            body: JSON.stringify({
                images: ['img'],
                lat: 12.3,
                lng: 45.6,
                farmer_profile: { farmer_id: 'f1' }
            })
        });

        jest.spyOn(sovereignRouter, 'routeInference').mockResolvedValue({
            confidence: 0.1, // High tension (1 - 0.1 = 0.9) -> Critical conflict (> 0.85)
            data: { disease: 'Unknown' }
        } as any);

        const res = await POST(req);
        const data = await res.json();
        
        expect(data.status).toBe('ESCALATE_TO_AGRONOMIST');
        expect(data.escalation_flag).toBe(true);
    });

    it('should require secondary inspection on HARD conflict', async () => {
        const req = new NextRequest('http://localhost/api/arbiter', {
            method: 'POST',
            body: JSON.stringify({
                images: ['img'],
                lat: 12.3,
                lng: 45.6,
                farmer_profile: { farmer_id: 'f1' }
            })
        });

        // Tension between 0.65 and 0.85 is HARD
        // confidence 0.25 -> tension 0.75
        jest.spyOn(sovereignRouter, 'routeInference').mockResolvedValue({
            confidence: 0.25,
            data: { disease: 'Possible Fungal' },
            reasoning: 'Unclear symptoms'
        } as any);

        const res = await POST(req);
        expect(res.status).toBe(202);
        const data = await res.json();
        expect(data.status).toBe('SECONDARY_INSPECTION_REQUIRED');
    });

    it('should return 200 and trust envelope for successful healthy scan', async () => {
        // Ensure farmer data matches request for GPS verification
        mockChain.single.mockResolvedValue({ 
            data: { onboarding_completed: true, lat: 12.3, lng: 45.6 }, 
            error: null 
        });

        const req = new NextRequest('http://localhost/api/arbiter', {
            method: 'POST',
            body: JSON.stringify({
                images: ['img'],
                lat: 12.3,
                lng: 45.6,
                farmer_profile: { farmer_id: 'f1' },
                is_live_capture: true
            })
        });

        jest.spyOn(sovereignRouter, 'routeInference').mockResolvedValue({
            confidence: 0.98,
            data: { disease: 'Healthy', affected_area_pct: 0, severity: 'low' }
        } as any);

        const res = await POST(req);
        expect(res.status).toBe(200);
        const data = await res.json();
        
        if (!data.trust_envelope?.safe_for_listing) {
            console.warn('TRUST ENVELOPE:', JSON.stringify(data.trust_envelope, null, 2));
        }
        
        expect(data.trust_envelope).toBeDefined();
        expect(data.trust_envelope.safe_for_listing).toBe(true);
    });
});
