/**
 * M-5 tripwire T4 (issue #51) — /api/notifications/register security
 * contract: session-authenticated users only, per-user rate limit,
 * strict token validation, identity NEVER taken from the client body.
 *
 * Source assertions pin the wiring (D3/D4: requireUserSession +
 * checkRateLimit on the VERIFIED user id); behavioral tests exercise the
 * POST handler with mocked guards — 401 for guests (NEW-1), 429 when
 * limited, 400 on malformed tokens, 200 + RPC upsert on the happy path
 * with user_id sourced ONLY from the session.
 */

jest.mock('@/lib/supabase', () => ({
    getSupabaseServerAdmin: jest.fn(),
}));

jest.mock('@/lib/security/route-guards', () => ({
    requireUserSession: jest.fn(),
}));

jest.mock('@/lib/security/rate-limit', () => ({
    checkRateLimit: jest.fn(),
}));

import { POST } from '@/app/api/notifications/register/route';
import { requireUserSession } from '@/lib/security/route-guards';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';

const mockedAuth = requireUserSession as jest.Mock;
const mockedLimit = checkRateLimit as jest.Mock;
const mockedAdmin = getSupabaseServerAdmin as jest.Mock;

const ROUTE_SRC = fs.readFileSync(
    path.join(__dirname, '../../../src/app/api/notifications/register/route.ts'),
    'utf8'
);

function makeReq(body: unknown): NextRequest {
    return {
        json: async () => body,
        headers: new Map(),
    } as unknown as NextRequest;
}

const VALID_TOKEN = 'a'.repeat(140);

beforeEach(() => {
    jest.clearAllMocks();
});

describe('T4 — wiring pinned in source (D3/D4/O6)', () => {
    it('guards with requireUserSession (not a fabricated guard name)', () => {
        expect(ROUTE_SRC).toContain('requireUserSession');
    });

    it('rate limits 5 per hour on the verified user id', () => {
        expect(ROUTE_SRC).toMatch(/checkRateLimit\(userId,\s*'fcm_register',\s*5,\s*60\s*\*\s*60\s*\*\s*1000\)/);
    });

    it('passes ONLY session-derived user_id into the RPC (O6 — client never sends identity)', () => {
        expect(ROUTE_SRC).toMatch(/p_user_id:\s*userId/);
        expect(ROUTE_SRC).not.toMatch(/p_user_id:\s*(token|body|req)/i);
    });
});

describe('T4 — behavioral contract', () => {
    it('401 for guests / unauthenticated callers (NEW-1)', async () => {
        mockedAuth.mockResolvedValue(
            NextResponse401()
        );

        const res = await POST(makeReq({ token: VALID_TOKEN, platform: 'web' }));

        expect(res.status).toBe(401);
        expect(mockedLimit).not.toHaveBeenCalled();
    });

    it('429 when the per-user limit is hit', async () => {
        mockedAuth.mockResolvedValue({ user: { id: 'user-1' } });
        mockedLimit.mockResolvedValue(true);

        const res = await POST(makeReq({ token: VALID_TOKEN, platform: 'web' }));

        expect(res.status).toBe(429);
    });

    it('400 on a token that is too short', async () => {
        mockedAuth.mockResolvedValue({ user: { id: 'user-1' } });
        mockedLimit.mockResolvedValue(false);

        const res = await POST(makeReq({ token: 'short-token', platform: 'web' }));

        expect(res.status).toBe(400);
    });

    it('400 on a token with illegal characters', async () => {
        mockedAuth.mockResolvedValue({ user: { id: 'user-1' } });
        mockedLimit.mockResolvedValue(false);

        const res = await POST(makeReq({ token: 'x'.repeat(140) + '!!!', platform: 'web' }));

        expect(res.status).toBe(400);
    });

    it('400 on a malformed platform is silently defaulted to web (not rejected)', async () => {
        mockedAuth.mockResolvedValue({ user: { id: 'user-1' } });
        mockedLimit.mockResolvedValue(false);
        const rpcMock = jest.fn().mockResolvedValue({ error: null });
        mockedAdmin.mockReturnValue({ rpc: rpcMock });

        const res = await POST(makeReq({ token: VALID_TOKEN, platform: 'not-a-platform' }));

        expect(res.status).toBe(200);
        expect(rpcMock).toHaveBeenCalledWith(
            'sync_fcm_token',
            expect.objectContaining({ p_platform: 'web' })
        );
    });

    it('200 happy path: RPC receives the SESSION user id, never a body id', async () => {
        mockedAuth.mockResolvedValue({ user: { id: 'session-user' } });
        mockedLimit.mockResolvedValue(false);
        const rpcMock = jest.fn().mockResolvedValue({ error: null });
        mockedAdmin.mockReturnValue({ rpc: rpcMock });

        const res = await POST(makeReq({
            token: VALID_TOKEN,
            platform: 'web',
            user_id: 'attacker-controlled-id', // must be ignored entirely
        }));

        expect(res.status).toBe(200);
        expect(rpcMock).toHaveBeenCalledWith('sync_fcm_token', {
            p_user_id: 'session-user',
            p_token: VALID_TOKEN,
            p_platform: 'web',
        });
    });

    it('500 when the RPC fails', async () => {
        mockedAuth.mockResolvedValue({ user: { id: 'user-1' } });
        mockedLimit.mockResolvedValue(false);
        mockedAdmin.mockReturnValue({
            rpc: jest.fn().mockResolvedValue({ error: { message: 'boom' } }),
        });

        const res = await POST(makeReq({ token: VALID_TOKEN, platform: 'web' }));

        expect(res.status).toBe(500);
    });

    it('400 on unparseable JSON body', async () => {
        mockedAuth.mockResolvedValue({ user: { id: 'user-1' } });
        mockedLimit.mockResolvedValue(false);

        const res = await POST({
            json: async () => { throw new Error('bad json'); },
        } as unknown as NextRequest);

        expect(res.status).toBe(400);
    });
});

/** Minimal 401 NextResponse stand-in shaped like requireUserSession's return. */
function NextResponse401() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return new (require('next/server').NextResponse)(
        JSON.stringify({ success: false, error: 'unauthorized' }),
        { status: 401 }
    );
}
