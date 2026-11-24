import { POST } from '../app/api/arbiter/route';
import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { sovereignRouter } from '@/lib/ai/sov-stack/ensemble-router';
import { OpenMeteoWeatherAdapter } from '@/lib/adapters/open-meteo-weather-adapter';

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

// 🛡️ R460-C: Open-Meteo network isolation. InferenceService constructs
// OpenMeteoWeatherAdapter at module load as its default weather port, so every
// VISION-flow request below would otherwise perform a live HTTPS call to
// api.open-meteo.com (probe evidence on pristine main: 4 outbound calls, one
// per VISION test; observed per-test latency 295-1200 ms). Spying the class
// prototype replaces fetchWeather for every instance - including the
// module-load default - with a deterministic fixture and zero network I/O.
const fetchWeatherSpy = jest.spyOn(OpenMeteoWeatherAdapter.prototype, 'fetchWeather');
const DETERMINISTIC_WEATHER = { temp: 28, humidity: 70, rainfall_mm_14d: 12.5 };

describe('Arbiter API Route Characterization', () => {
    
    beforeEach(() => {
        jest.clearAllMocks();
        fetchWeatherSpy.mockResolvedValue(DETERMINISTIC_WEATHER);
        (checkRateLimit as jest.Mock).mockResolvedValue(false);
        jest.spyOn(sovereignRouter, 'routeInference').mockResolvedValue({
            status: 'SOVEREIGN_VERIFIED',
            confidence: 0.95,
            data: { disease: 'Healthy', severity: 'low', affected_area_pct: 0 }
        } as any);
    });

    it('should return 400 with a specific error for an empty request body', async () => {
        // R460-C: replaced a vacuous `expect(res.status).toBeDefined()` inside
        // `try { ... } catch (e) {}` - which passed for any status and swallowed
        // thrown errors - with falsifiable assertions on the actual contract:
        // the farmer-identity guard (arbiter-service.ts) answers 400 with a
        // specific error before any inference work starts.
        const req = new NextRequest('http://localhost/api/arbiter', {
            method: 'POST',
            body: JSON.stringify({})
        });

        const res = await POST(req);
        const data = await res.json();

        expect(res.status).toBe(400);
        expect(data.error).toBe('Missing farmer_profile.farmer_id');
        expect(fetchWeatherSpy).not.toHaveBeenCalled();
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

    it('must source weather from the isolated Open-Meteo port with request coordinates (no live network)', async () => {
        // R460-C hermeticity contract + negative control: weather input must
        // come from the spied adapter (called once, with the request's exact
        // coordinates) and no fetch may escape to the live Open-Meteo API.
        // R460 Seat A correction (Chair finding #185/7070393619): the previous
        // recorder forwarded unexpected calls to the real fetch, so a removed
        // weather spy could complete a live Open-Meteo round-trip before the
        // no-egress assertion failed. The sentinel below is fail-closed and
        // zero-egress: it records the attempted URL and rejects locally,
        // never forwarding to an actual fetch, so any escape surfaces as an
        // immediate local error instead of a silent network round-trip.
        const realFetch = global.fetch;
        const outboundUrls: string[] = [];
        global.fetch = (async (input: any, _init?: any) => {
            const url = typeof input === 'string' ? input : String(input?.url ?? input);
            outboundUrls.push(url);
            throw new Error(
                `fail-closed test sentinel: blocked outbound fetch to ${url} ` +
                '(zero network egress; the request was rejected locally before any socket I/O)'
            );
        }) as typeof fetch;

        try {
            const req = new NextRequest('http://localhost/api/arbiter', {
                method: 'POST',
                body: JSON.stringify({
                    images: ['img'],
                    lat: 12.3,
                    lng: 45.6,
                    farmer_profile: { farmer_id: 'f1' }
                })
            });

            const res = await POST(req);

            expect(res.status).toBe(200);
            expect(fetchWeatherSpy).toHaveBeenCalledTimes(1);
            expect(fetchWeatherSpy).toHaveBeenCalledWith(12.3, 45.6);
            expect(outboundUrls.filter(u => u.includes('open-meteo'))).toEqual([]);
        } finally {
            global.fetch = realFetch;
        }
    });
});
