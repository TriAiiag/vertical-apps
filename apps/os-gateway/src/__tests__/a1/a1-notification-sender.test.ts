/**
 * A1 (issue #55) + #56 (issue audit) — NotificationSender unit contract.
 *
 *   #56  status-aware escrow push: a HELD_* payout must NEVER be announced
 *        as "released to your account" — neutral, amount-free wording;
 *        PENDING/PROCESSING/PROCESSED get the escrow-phrased truth; a
 *        status-less entry keeps the legacy text (backward compat).
 *   A1   sendEscrowReleaseDigest: TEMPLATE path only (R-1), Telugu
 *        language code, DPDP-minimal parameters (rupees + count ONLY),
 *        rupee formatting from paise, and honest false propagation for
 *        the route's claim-first retry semantics.
 *
 * Mocks: supabase admin client, whatsapp integration, fcm-admin — the
 * sender's own logic is what's under test (m5-notification-sender.test.ts
 * pattern, extended for the A1/#56 surface).
 */

jest.mock('@/lib/supabase', () => ({
    getSupabaseServerAdmin: jest.fn(),
}));

jest.mock('@/lib/integrations/whatsapp', () => ({
    sendWhatsAppMessage: jest.fn().mockResolvedValue(true),
}));

jest.mock('@/lib/integrations/fcm-admin', () => ({
    getFcmAdmin: jest.fn(),
    isFcmConfigured: jest.fn(),
    resetFcmAdminForTests: jest.fn(),
}));

import { NotificationSender } from '@/lib/services/notification-sender';
import { sendWhatsAppMessage } from '@/lib/integrations/whatsapp';
import { isFcmConfigured } from '@/lib/integrations/fcm-admin';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { getFcmAdmin } from '@/lib/integrations/fcm-admin';

const mockedSend = sendWhatsAppMessage as jest.MockedFunction<typeof sendWhatsAppMessage>;
const mockedConfigured = isFcmConfigured as jest.MockedFunction<typeof isFcmConfigured>;
const mockedAdmin = getSupabaseServerAdmin as jest.MockedFunction<typeof getSupabaseServerAdmin>;
const mockedFcmApp = getFcmAdmin as jest.MockedFunction<typeof getFcmAdmin>;

/** Builds a chainable mock supabase admin client for the sender's needs. */
function mockSupabase(opts: {
    tokenRows?: Array<{ id: string; token: string }>;
    farmerRows?: Array<{ id: string; user_id: string | null }>;
}) {
    const fromMock = jest.fn().mockImplementation((table: string) => {
        if (table === 'fcm_tokens') {
            return {
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnValue(
                    Promise.resolve({ data: opts.tokenRows ?? [], error: null })
                ),
                delete: jest.fn().mockReturnValue(Promise.resolve({})),
            };
        }
        if (table === 'farmers') {
            return {
                select: jest.fn().mockReturnThis(),
                in: jest.fn().mockReturnValue(
                    Promise.resolve({ data: opts.farmerRows ?? [], error: null })
                ),
            };
        }
        throw new Error(`unexpected table: ${table}`);
    });
    mockedAdmin.mockReturnValue({ from: fromMock } as any);
    return { fromMock };
}

function mockMessaging(sendMock: jest.Mock) {
    mockedFcmApp.mockReturnValue({ messaging: () => ({ send: sendMock }) } as any);
}

beforeEach(() => {
    jest.clearAllMocks();
    mockedSend.mockResolvedValue(true);
});

describe('#56 — escrow-released push bodies are STATUS-AWARE', () => {
    const runEscrowReleased = async (status: string | null | undefined) => {
        mockedConfigured.mockReturnValue(true);
        const sendMock = jest.fn().mockResolvedValue('msg-id');
        mockMessaging(sendMock);
        mockSupabase({
            farmerRows: [{ id: 'f-1', user_id: 'user-1' }],
            tokenRows: [{ id: 't1', token: 'a'.repeat(140) }],
        });

        await NotificationSender.escrowReleased({
            farmerEntries: [{ farmer_id: 'f-1', amount: 5000000, status }],
        });
        return sendMock;
    };

    it('HELD_FOR_REVIEW → neutral, amount-free body (the support-nightmare fix)', async () => {
        const sendMock = await runEscrowReleased('HELD_FOR_REVIEW');
        expect(sendMock).toHaveBeenCalledTimes(1);
        const body = sendMock.mock.calls[0][0].notification.body;
        expect(body).toBe('Escrow update available — see your account.');
        expect(body).not.toContain('₹');
        expect(body).not.toContain('released');
    });

    it('HELD_FOR_COMPLIANCE → same neutral body (defensive: vocabulary exists)', async () => {
        const sendMock = await runEscrowReleased('HELD_FOR_COMPLIANCE');
        const body = sendMock.mock.calls[0][0].notification.body;
        expect(body).toBe('Escrow update available — see your account.');
        expect(body).not.toContain('₹');
    });

    it('PENDING → escrow-phrased truth with amount (never "to your account")', async () => {
        const sendMock = await runEscrowReleased('PENDING');
        const body = sendMock.mock.calls[0][0].notification.body;
        expect(body).toBe('₹50,000 released from escrow.');
        expect(body).not.toContain('account');
    });

    it('PROCESSED → escrow-phrased body with amount', async () => {
        const sendMock = await runEscrowReleased('PROCESSED');
        expect(sendMock.mock.calls[0][0].notification.body).toBe('₹50,000 released from escrow.');
    });

    it('status null → legacy text preserved (backward-compatible shape)', async () => {
        const sendMock = await runEscrowReleased(null);
        expect(sendMock.mock.calls[0][0].notification.body).toBe('₹50,000 released to your account.');
    });
});

describe('A1 — sendEscrowReleaseDigest (template path, DPDP-minimal)', () => {
    it('sends the escrow_release_digest TEMPLATE with Telugu language code', async () => {
        await NotificationSender.sendEscrowReleaseDigest({
            farmerPhone: '919800000001',
            totalNetPaise: 125000,
            orderCount: 3,
        });

        expect(mockedSend).toHaveBeenCalledTimes(1);
        const payload = mockedSend.mock.calls[0][0];
        expect(payload.to).toBe('919800000001');
        expect(payload.text).toBeUndefined(); // template path ONLY (R-1)
        expect(payload.template.name).toBe('escrow_release_digest');
        expect(payload.template.language).toEqual({ code: 'te' });
    });

    it('T5 DPDP — parameters carry ONLY rupees + count, no PII', async () => {
        await NotificationSender.sendEscrowReleaseDigest({
            farmerPhone: '919800000001',
            totalNetPaise: 125000,
            orderCount: 3,
        });

        const params = mockedSend.mock.calls[0][0].template.components[0].parameters;
        expect(params).toEqual([
            { type: 'text', text: '1,250' }, // paise → rupees, en-IN grouping
            { type: 'text', text: '3' },
        ]);
        // No farmer name, no phone number, no order ids in the payload body
        const flat = JSON.stringify(params);
        expect(flat).not.toContain('919800000001');
        expect(flat).not.toContain('farmer');
    });

    it('formats paise to rupees with en-IN grouping (T4-adjacent money shape)', async () => {
        await NotificationSender.sendEscrowReleaseDigest({
            farmerPhone: '919800000002',
            totalNetPaise: 5000000,
            orderCount: 12,
        });

        const params = mockedSend.mock.calls[0][0].template.components[0].parameters;
        expect(params[0].text).toBe('50,000');
        expect(params[1].text).toBe('12');
    });

    it('propagates send failure honestly (route claim-first retry depends on it)', async () => {
        mockedSend.mockResolvedValue(false);
        const ok = await NotificationSender.sendEscrowReleaseDigest({
            farmerPhone: '919800000001',
            totalNetPaise: 125000,
            orderCount: 3,
        });
        expect(ok).toBe(false);
    });
});
