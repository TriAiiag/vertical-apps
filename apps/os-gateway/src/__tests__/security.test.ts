import { signAdminSession, verifyAdminSession } from '../lib/security/route-guards';

// Mock the environment variable
process.env.ADMIN_SESSION_SECRET = 'test-secret-for-jest-2026';

describe('Admin Session Security Primitives', () => {
    it('should correctly sign and verify a valid "authenticated" session', async () => {
        const signed = await signAdminSession(`authenticated:${Date.now()}`);
        expect(await verifyAdminSession(signed)).toBe(true);
    });

    it('should reject a tampered session value', async () => {
        const signed = await signAdminSession(`authenticated:${Date.now()}`);
        const [val, sig] = signed.split('.');
        const tampered = `hacker:${Date.now()}.${sig}`;
        expect(await verifyAdminSession(tampered)).toBe(false);
    });

    it('should reject a session with an invalid signature', async () => {
        const signed = await signAdminSession(`authenticated:${Date.now()}`);
        const [val, sig] = signed.split('.');
        const tampered = `${val}.0000000000000000000000000000000000000000000000000000000000000000`;
        expect(await verifyAdminSession(tampered)).toBe(false);
    });

    it('should reject undefined or empty sessions', async () => {
        expect(await verifyAdminSession(undefined)).toBe(false);
        expect(await verifyAdminSession('')).toBe(false);
    });

    it('should reject sessions with non-authenticated payload', async () => {
        const signed = await signAdminSession(`guest:${Date.now()}`);
        expect(await verifyAdminSession(signed)).toBe(false);
    });
});
