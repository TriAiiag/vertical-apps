/**
 * Test Suite: ip-utils — W1 r180 contract (platform-managed headers first).
 *
 * The pre-r180 suite pinned a DEAD environment contract: it mocked
 * `(req as any).ip`, which Next 15 no longer provides (r179 Seat D F3),
 * and pinned cf-connecting-ip AHEAD of every platform header — the exact
 * spoofable order that collapsed all honest Vercel clients into the shared
 * 127.0.0.1 rate-limit bucket. This suite pins the rewritten priority:
 *
 *   x-vercel-forwarded-for → x-forwarded-for (leftmost) → x-real-ip
 *   → cf-connecting-ip (proxy-convention, last) → 127.0.0.1 sentinel
 *
 * Ground truth for "platform-managed": Vercel's official request-header
 * docs — x-forwarded-for / x-vercel-forwarded-for / x-real-ip are set by
 * the platform to the connecting client's IP, and client-supplied
 * x-forwarded-for values are overwritten (anti-spoofing, non-Enterprise).
 */
import { getClientIP } from '@/lib/security/ip-utils';
import { NextRequest } from 'next/server';

// Minimal mock satisfying the NextRequest surface getClientIP touches.
// NOTE: no `ip` property anymore — req.ip is dead on Next 15 and the
// utility must not read it.
function mockRequest(headersObj: Record<string, string>): NextRequest {
    const headers = new Headers();
    Object.entries(headersObj).forEach(([k, v]) => headers.set(k, v));
    return { headers } as unknown as NextRequest;
}

describe('getClientIP (W1 r180 platform-managed priority)', () => {
    it('reads x-vercel-forwarded-for first (Vercel-managed, survives proxy layers)', () => {
        const req = mockRequest({
            'x-vercel-forwarded-for': '203.0.113.10',
            'x-forwarded-for': '198.51.100.20',
            'x-real-ip': '198.51.100.30',
            'cf-connecting-ip': '192.0.2.40'
        });
        expect(getClientIP(req)).toBe('203.0.113.10');
    });

    it('falls back to platform-managed x-forwarded-for, leftmost entry of the chain', () => {
        const req = mockRequest({
            'x-forwarded-for': '203.0.113.11, 10.0.0.1, 10.0.0.2',
            'x-real-ip': '198.51.100.30',
            'cf-connecting-ip': '192.0.2.40'
        });
        expect(getClientIP(req)).toBe('203.0.113.11');
    });

    it('falls back to x-real-ip (Vercel sets it identical to x-forwarded-for)', () => {
        const req = mockRequest({
            'x-real-ip': '203.0.113.12',
            'cf-connecting-ip': '192.0.2.40'
        });
        expect(getClientIP(req)).toBe('203.0.113.12');
    });

    it('uses forgeable cf-connecting-ip ONLY after every platform header (no Cloudflare in front today)', () => {
        const req = mockRequest({ 'cf-connecting-ip': '203.0.113.13' });
        expect(getClientIP(req)).toBe('203.0.113.13');
    });

    it('returns the 127.0.0.1 sentinel when no header is present (local dev / unknown topology)', () => {
        const req = mockRequest({});
        expect(getClientIP(req)).toBe('127.0.0.1');
    });

    it('NEVER promotes a forged cf-connecting-ip above platform-managed headers (the r179 spoof)', () => {
        const req = mockRequest({
            'cf-connecting-ip': '6.6.6.6',          // attacker-forged
            'x-forwarded-for': '203.0.113.14'      // platform-set truth
        });
        expect(getClientIP(req)).toBe('203.0.113.14');
    });

    it('ignores a dead (req as any).ip — Next 15 removed it; the utility must not resurrect it', () => {
        const req = mockRequest({ 'x-forwarded-for': '203.0.113.15' }) as any;
        req.ip = '6.6.6.6'; // even if some shim provides it, platform headers win
        expect(getClientIP(req)).toBe('203.0.113.15');
    });

    it('trims whitespace around chain entries', () => {
        const req = mockRequest({ 'x-forwarded-for': '  203.0.113.16  , 10.0.0.1' });
        expect(getClientIP(req)).toBe('203.0.113.16');
    });

    it('skips an empty x-vercel-forwarded-for and resolves via x-forwarded-for', () => {
        const req = mockRequest({
            'x-vercel-forwarded-for': '',
            'x-forwarded-for': '203.0.113.17'
        });
        expect(getClientIP(req)).toBe('203.0.113.17');
    });
});
