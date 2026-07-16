/**
 * Test Suite: ip-utils
 * Source: src/lib/security/ip-utils.ts
 */
import { getClientIP } from '@/lib/security/ip-utils';
import { NextRequest } from 'next/server';

// Helper to mock NextRequest with specific headers and IP
function mockRequest(headersObj: Record<string, string>, ip?: string): NextRequest {
    const headers = new Headers();
    Object.entries(headersObj).forEach(([k, v]) => headers.set(k, v));
    
    // Create a minimal mock that satisfies the NextRequest interface for our needs
    const req = {
        headers,
        ip
    } as unknown as NextRequest;
    
    return req;
}

describe('getClientIP', () => {
    it('returns req.ip when available (Vercel Edge)', () => {
        const req = mockRequest({}, '192.168.1.100');
        expect(getClientIP(req)).toBe('192.168.1.100');
    });

    it('falls back to cf-connecting-ip header (Cloudflare)', () => {
        const req = mockRequest({ 'cf-connecting-ip': '203.0.113.50' });
        expect(getClientIP(req)).toBe('203.0.113.50');
    });

    it('falls back to x-real-ip header (Nginx)', () => {
        const req = mockRequest({ 'x-real-ip': '198.51.100.25' });
        expect(getClientIP(req)).toBe('198.51.100.25');
    });

    it('returns 127.0.0.1 when no headers or ip are present', () => {
        const req = mockRequest({});
        expect(getClientIP(req)).toBe('127.0.0.1');
    });

    it('prioritizes req.ip over all headers', () => {
        const req = mockRequest({
            'cf-connecting-ip': 'cf-ip',
            'x-real-ip': 'nginx-ip'
        }, 'vercel-ip');
        expect(getClientIP(req)).toBe('vercel-ip');
    });

    it('prioritizes cf-connecting-ip over x-real-ip', () => {
        const req = mockRequest({
            'cf-connecting-ip': 'cf-ip',
            'x-real-ip': 'nginx-ip'
        });
        expect(getClientIP(req)).toBe('cf-ip');
    });
});
