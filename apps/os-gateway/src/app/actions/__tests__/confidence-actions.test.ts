/**
 * R457-2 T4 red-first security tests — burnConfidenceToDB authorization
 * boundary (issue #103 comment 7054344950; risk basis R456-B #103
 * comment 7052623271).
 *
 * Threat model: this "use server" action is invokable by direct POST
 * (Next-Action header) INDEPENDENT of the /admin page layout guard —
 * layout redirects do not gate Server Action invocations in Next.js
 * 15.5.28. Previously it reached getSupabaseServerAdmin() (service role,
 * RLS-bypassing) with zero authorization and unvalidated label/score.
 *
 * All tests invoke the exported action DIRECTLY — hermetic server-action
 * entry with no page, no layout, no public endpoint probe, no live DB,
 * no network. Guards and the service-role client are mocked at module
 * boundaries (repo convention, cf. m5-push-register-route.test.ts).
 *
 * Pins:
 *   W1 action wires the repo-canonical guards (verifyAdminSession /
 *      getSupabaseServerClient) — not a fabricated guard;
 *   W2 authorization runs BEFORE any service-role client acquisition;
 *   W3 no weaker fallback (no browser client, no service-role env read,
 *      nothing trusted from caller arguments);
 *   B* behavior: unauthenticated / non-admin / throwing guard paths deny
 *      fail-closed with getSupabaseServerAdmin NEVER called; malformed
 *      label / non-finite / out-of-range score deny; authorized valid
 *      invocation performs the upsert with a normalized label.
 */

jest.mock('next/headers', () => ({ cookies: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ getSupabaseServerAdmin: jest.fn() }));
jest.mock('@/lib/security/route-guards', () => ({
    verifyAdminSession: jest.fn(),
    getSupabaseServerClient: jest.fn(),
}));

import { cookies } from 'next/headers';
import { burnConfidenceToDB } from '@/app/actions/confidence-actions';
import {
    verifyAdminSession,
    getSupabaseServerClient,
} from '@/lib/security/route-guards';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';

const mockedCookies = cookies as unknown as jest.Mock;
const mockedVerify = verifyAdminSession as jest.Mock;
const mockedServerClient = getSupabaseServerClient as jest.Mock;
const mockedAdmin = getSupabaseServerAdmin as jest.Mock;

const ACTION_SRC = fs.readFileSync(
    path.join(__dirname, '..', 'confidence-actions.ts'),
    'utf8',
);

/** Cookie store mock: absent cookies return { value: undefined }. */
function setCookies(map: Record<string, string | undefined>): void {
    mockedCookies.mockReset().mockResolvedValue({
        get: (name: string) =>
            Object.prototype.hasOwnProperty.call(map, name)
                ? { value: map[name] }
                : undefined,
    });
}

/** Supabase (anon, RLS-bound) session path: user with profile role. */
function setSupabaseSession(role: string | null, userId = 'u-1'): void {
    const single = jest.fn().mockResolvedValue({
        data: role === null ? null : { role },
    });
    const eq = jest.fn().mockReturnValue({ single });
    const select = jest.fn().mockReturnValue({ eq });
    const from = jest.fn().mockReturnValue({ select });
    mockedServerClient.mockReset().mockResolvedValue({
        auth: {
            getUser: jest.fn().mockResolvedValue({
                data: { user: role === null ? null : { id: userId } },
            }),
        },
        from,
    });
}

/** Service-role admin client mock; returns handles for assertions. */
function setAdminUpsert(result: { data?: unknown; error?: unknown }) {
    mockedAdmin.mockReset();
    const upsert = jest.fn().mockResolvedValue(result);
    const from = jest.fn().mockReturnValue({ upsert });
    mockedAdmin.mockReturnValue({ from });
    return { from, upsert };
}

beforeEach(() => {
    jest.clearAllMocks();
});

describe('W — authorization wiring pinned in source', () => {
    it('W1: wires the repo-canonical guards, not a fabricated one', () => {
        expect(ACTION_SRC).toContain('verifyAdminSession');
        expect(ACTION_SRC).toContain('getSupabaseServerClient');
        expect(ACTION_SRC).toContain('@/lib/security/route-guards');
    });

    it('W2: authorization precedes any service-role client acquisition', () => {
        const authzPos = ACTION_SRC.indexOf('await requireOperator()');
        const adminPos = ACTION_SRC.indexOf('getSupabaseServerAdmin()');
        expect(authzPos).toBeGreaterThanOrEqual(0);
        expect(adminPos).toBeGreaterThanOrEqual(0);
        expect(authzPos).toBeLessThan(adminPos);
    });

    it('W3: no weaker fallback client or caller-trusted role', () => {
        expect(ACTION_SRC).not.toContain('getSupabaseBrowserClient');
        expect(ACTION_SRC).not.toContain('SUPABASE_SERVICE_ROLE');
        expect(ACTION_SRC).not.toContain('role:');
    });
});

describe('B — authorization boundary (direct server-action entry)', () => {
    it('b1: direct invocation with no cookies and no session is denied; privileged client never obtained', async () => {
        setCookies({});
        mockedVerify.mockResolvedValue(false);
        setSupabaseSession(null);
        const result = await burnConfidenceToDB('Rice Blast', 0.97);
        expect(result).toEqual({ success: false, reason: 'Unauthorized.' });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b2: valid legacy signed cookie authorizes without touching the Supabase session path', async () => {
        setCookies({ jayeone_admin_session: 'admin:1732147200.deadbeef' });
        mockedVerify.mockResolvedValue(true);
        const { upsert } = setAdminUpsert({ data: { ok: true }, error: null });
        const result = await burnConfidenceToDB('Rice Blast', 0.97);
        expect(result).toEqual({ success: true, data: { ok: true } });
        expect(mockedServerClient).not.toHaveBeenCalled();
        expect(upsert).toHaveBeenCalledTimes(1);
    });

    it('b3: Supabase session with profile role "admin" authorizes', async () => {
        setCookies({});
        mockedVerify.mockResolvedValue(false);
        setSupabaseSession('admin');
        const { upsert } = setAdminUpsert({ data: { ok: true }, error: null });
        const result = await burnConfidenceToDB('Rice Blast', 0.97);
        expect(result).toEqual({ success: true, data: { ok: true } });
        expect(upsert).toHaveBeenCalledTimes(1);
    });

    it('b4: Supabase session with profile role "OPERATOR" authorizes (admin-layout parity)', async () => {
        setCookies({});
        mockedVerify.mockResolvedValue(false);
        setSupabaseSession('OPERATOR');
        const { upsert } = setAdminUpsert({ data: { ok: true }, error: null });
        const result = await burnConfidenceToDB('Rice Blast', 0.97);
        expect(result).toEqual({ success: true, data: { ok: true } });
        expect(upsert).toHaveBeenCalledTimes(1);
    });

    it('b5: Supabase session with non-admin role is denied; privileged client never obtained', async () => {
        setCookies({});
        mockedVerify.mockResolvedValue(false);
        setSupabaseSession('farmer');
        const result = await burnConfidenceToDB('Rice Blast', 0.97);
        expect(result).toEqual({ success: false, reason: 'Unauthorized.' });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b6: throwing legacy-cookie verifier fails closed (denied, no privileged client)', async () => {
        setCookies({});
        mockedVerify.mockRejectedValue(new Error('guard exploded'));
        setSupabaseSession(null);
        const result = await burnConfidenceToDB('Rice Blast', 0.97);
        expect(result).toEqual({ success: false, reason: 'Unauthorized.' });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b7: throwing Supabase session client fails closed (denied, no privileged client)', async () => {
        setCookies({});
        mockedVerify.mockResolvedValue(false);
        mockedServerClient.mockReset().mockRejectedValue(new Error('ssr boom'));
        const result = await burnConfidenceToDB('Rice Blast', 0.97);
        expect(result).toEqual({ success: false, reason: 'Unauthorized.' });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });
});

describe('B — input validation (authorized caller)', () => {
    beforeEach(() => {
        setCookies({ jayeone_admin_session: 'admin:1732147200.deadbeef' });
        mockedVerify.mockResolvedValue(true);
    });

    it('b8: NaN score is rejected fail-closed (previously passed the < 0.90 gate)', async () => {
        const result = await burnConfidenceToDB('Rice Blast', NaN);
        expect(result).toEqual({
            success: false,
            reason: 'Confidence out of range for burn-in.',
        });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b9: Infinity score is rejected fail-closed', async () => {
        const result = await burnConfidenceToDB('Rice Blast', Infinity);
        expect(result).toEqual({
            success: false,
            reason: 'Confidence out of range for burn-in.',
        });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b10: score above 1.0 is rejected (upper bound enforced)', async () => {
        const result = await burnConfidenceToDB('Rice Blast', 1.5);
        expect(result).toEqual({
            success: false,
            reason: 'Confidence out of range for burn-in.',
        });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b11: score below 0.90 keeps the original denial message', async () => {
        const result = await burnConfidenceToDB('Rice Blast', 0.5);
        expect(result).toEqual({
            success: false,
            reason: 'Confidence too low for burn-in.',
        });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b12: non-string label is rejected without throwing', async () => {
        const result = await burnConfidenceToDB(null as unknown as string, 0.97);
        expect(result).toEqual({ success: false, reason: 'Invalid label.' });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b13: blank/whitespace label is rejected', async () => {
        const result = await burnConfidenceToDB('   ', 0.97);
        expect(result).toEqual({ success: false, reason: 'Invalid label.' });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b14: label longer than 200 chars is rejected', async () => {
        const result = await burnConfidenceToDB('x'.repeat(201), 0.97);
        expect(result).toEqual({ success: false, reason: 'Invalid label.' });
        expect(mockedAdmin).not.toHaveBeenCalled();
    });

    it('b15: authorized valid invocation upserts with trimmed label and bounded score', async () => {
        const { from, upsert } = setAdminUpsert({
            data: { ok: true },
            error: null,
        });
        const result = await burnConfidenceToDB('  Rice Blast  ', 0.97);
        expect(result).toEqual({ success: true, data: { ok: true } });
        expect(from).toHaveBeenCalledWith('biological_formulas');
        expect(upsert).toHaveBeenCalledWith(
            {
                target_signal: 'Rice Blast',
                confidence_score: 0.97,
                last_verified_at: expect.stringMatching(
                    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
                ),
                status: 'MASTER_VERIFIED',
            },
            { onConflict: 'target_signal' },
        );
    });

    it('b16: a 200-char label is exactly at the bound and is accepted', async () => {
        setAdminUpsert({ data: { ok: true }, error: null });
        const result = await burnConfidenceToDB('y'.repeat(200), 0.99);
        expect(result).toEqual({ success: true, data: { ok: true } });
    });

    it('b17: upstream DB error is surfaced as failure (existing behavior preserved)', async () => {
        setAdminUpsert({ data: null, error: { message: 'column missing' } });
        const result = await burnConfidenceToDB('Rice Blast', 0.97);
        expect(result).toEqual({
            success: false,
            error: { message: 'column missing' },
        });
    });
});
