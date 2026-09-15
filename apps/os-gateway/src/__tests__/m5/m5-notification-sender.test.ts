/**
 * M-5 tripwires T1 + T5 (issue #51) — NotificationSender unit contract.
 *
 *   T1  FCM sender unit: with the Admin SDK mocked, a registered token
 *       produces an FCM send attempt; token lookup failures and send
 *       failures are non-fatal; unregistered-token error codes prune the
 *       row.
 *   T5  WhatsApp bedrock: `orderConfirmed` ALWAYS invokes WhatsApp —
 *       with zero FCM tokens, with FCM unconfigured, with FCM errored.
 *       FCM can never gate the bedrock channel. Guest orders (no
 *       customerUserId) send no FCM at all (NEW-1).
 *
 * Mocks: supabase admin client, whatsapp integration, fcm-admin. The
 * sender's own logic is what's under test — exactly the unit boundary the
 * debate specified (Round 3 checklist item 4, T1).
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
    deleteCalls?: string[][];
}) {
    const deleteMock = jest.fn().mockImplementation((arg: { in: string[] }) => {
        (opts.deleteCalls ??= []).push(arg.in as string[]);
        return Promise.resolve({});
    });
    const fromMock = jest.fn().mockImplementation((table: string) => {
        if (table === 'fcm_tokens') {
            return {
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnValue(
                    Promise.resolve({ data: opts.tokenRows ?? [], error: null })
                ),
                delete: deleteMock,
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
    return { fromMock, deleteMock };
}

function mockMessaging(sendMock: jest.Mock) {
    mockedFcmApp.mockReturnValue({ messaging: () => ({ send: sendMock }) } as any);
}

const baseOrderParams = {
    customerPhone: '919999999999',
    customerUserId: null,
    farmerUserIds: [] as string[],
    shortId: 'ABC123',
    itemsSummary: 'Spinach ×2',
    totalAmount: 240,
    orderId: '00000000-0000-0000-0000-000000000001',
    siteUrl: 'https://example.com',
    whatsappText: '✅ Order #ABC123 confirmed!',
};

beforeEach(() => {
    jest.clearAllMocks();
    mockedSend.mockResolvedValue(true);
});

describe('T5 — WhatsApp bedrock (orderConfirmed always attempts WhatsApp)', () => {
    it('sends WhatsApp with zero FCM tokens and FCM unconfigured', async () => {
        mockedConfigured.mockReturnValue(false);
        mockSupabase({ tokenRows: [] });

        await NotificationSender.orderConfirmed(baseOrderParams);

        expect(mockedSend).toHaveBeenCalledTimes(1);
        expect(mockedSend).toHaveBeenCalledWith(
            expect.objectContaining({ to: '919999999999', text: baseOrderParams.whatsappText })
        );
    });

    it('sends WhatsApp even when FCM has a registered token', async () => {
        mockedConfigured.mockReturnValue(true);
        const sendMock = jest.fn().mockResolvedValue('msg-id');
        mockMessaging(sendMock);
        mockSupabase({ tokenRows: [{ id: 't1', token: 'a'.repeat(140) }] });

        await NotificationSender.orderConfirmed({
            ...baseOrderParams,
            customerUserId: 'user-1',
        });

        expect(mockedSend).toHaveBeenCalledTimes(1); // bedrock, not gated
        expect(sendMock).toHaveBeenCalled(); // overlay attempted
    });

    it('sends WhatsApp even when the FCM leg throws', async () => {
        mockedConfigured.mockReturnValue(true);
        mockMessaging(jest.fn().mockImplementation(() => { throw new Error('FCM exploded'); }));
        mockSupabase({ tokenRows: [{ id: 't1', token: 'a'.repeat(140) }] });

        await NotificationSender.orderConfirmed({
            ...baseOrderParams,
            customerUserId: 'user-1',
        });

        expect(mockedSend).toHaveBeenCalledTimes(1); // bedrock survives
    });
});

describe('T1 — FCM sender unit (token overlay semantics)', () => {
    it('sends to every registered token of each targeted farmer', async () => {
        mockedConfigured.mockReturnValue(true);
        const sendMock = jest.fn().mockResolvedValue('msg-id');
        mockMessaging(sendMock);
        mockSupabase({
            farmerRows: [{ id: 'f-1', user_id: 'user-2' }],
            tokenRows: [
                { id: 't1', token: 'a'.repeat(140) },
                { id: 't2', token: 'b'.repeat(140) },
            ],
        });

        await NotificationSender.escrowReleased({
            farmerEntries: [{ farmer_id: 'f-1', amount: 125000 }],
        });

        expect(sendMock).toHaveBeenCalledTimes(2);
    });

    it('sends NOTHING when the farmer has no registered tokens', async () => {
        mockedConfigured.mockReturnValue(true);
        const sendMock = jest.fn();
        mockMessaging(sendMock);
        mockSupabase({
            farmerRows: [{ id: 'f-1', user_id: 'user-3' }],
            tokenRows: [],
        });

        await NotificationSender.escrowReleased({
            farmerEntries: [{ farmer_id: 'f-1', amount: 50000 }],
        });

        expect(sendMock).not.toHaveBeenCalled();
    });

    it('sends nothing for farmers without an app account (user_id null)', async () => {
        mockedConfigured.mockReturnValue(true);
        const sendMock = jest.fn();
        mockMessaging(sendMock);
        mockSupabase({
            farmerRows: [{ id: 'f-1', user_id: null }],
            tokenRows: [{ id: 't1', token: 'a'.repeat(140) }],
        });

        await NotificationSender.escrowReleased({
            farmerEntries: [{ farmer_id: 'f-1', amount: 50000 }],
        });

        expect(sendMock).not.toHaveBeenCalled();
    });

    it('skips entirely (no DB hit) when FCM is unconfigured', async () => {
        mockedConfigured.mockReturnValue(false);
        const adminMock = jest.fn();
        mockedAdmin.mockReturnValue(adminMock as any);

        await NotificationSender.escrowReleased({
            farmerEntries: [{ farmer_id: 'f-1', amount: 50000 }],
        });

        expect(adminMock).not.toHaveBeenCalled();
    });

    it('prunes tokens FCM reports as unregistered', async () => {
        mockedConfigured.mockReturnValue(true);
        const prunable = Object.assign(new Error('gone'), {
            code: 'messaging/registration-token-not-found',
        });
        const sendMock = jest.fn()
            .mockRejectedValueOnce(prunable)
            .mockResolvedValueOnce('msg-id');
        mockMessaging(sendMock);
        const { deleteMock } = mockSupabase({
            farmerRows: [{ id: 'f-1', user_id: 'user-5' }],
            tokenRows: [
                { id: 'stale', token: 'a'.repeat(140) },
                { id: 'live', token: 'b'.repeat(140) },
            ],
        });

        await NotificationSender.escrowReleased({
            farmerEntries: [{ farmer_id: 'f-1', amount: 50000 }],
        });

        expect(deleteMock).toHaveBeenCalled();
    });

    it('keeps tokens on non-prunable send errors', async () => {
        mockedConfigured.mockReturnValue(true);
        const transient = Object.assign(new Error('boom'), { code: 'messaging/internal-error' });
        const sendMock = jest.fn().mockRejectedValue(transient);
        mockMessaging(sendMock);
        const { deleteMock } = mockSupabase({
            farmerRows: [{ id: 'f-1', user_id: 'user-6' }],
            tokenRows: [{ id: 't1', token: 'a'.repeat(140) }],
        });

        await NotificationSender.escrowReleased({
            farmerEntries: [{ farmer_id: 'f-1', amount: 50000 }],
        });

        expect(deleteMock).not.toHaveBeenCalled();
    });
});

describe('NEW-1 — guests never receive push', () => {
    it('orderConfirmed with customerUserId=null sends no FCM at all', async () => {
        mockedConfigured.mockReturnValue(true);
        const sendMock = jest.fn();
        mockMessaging(sendMock);
        mockSupabase({ tokenRows: [{ id: 't1', token: 'a'.repeat(140) }] });

        await NotificationSender.orderConfirmed(baseOrderParams); // guest

        expect(mockedSend).toHaveBeenCalledTimes(1); // WhatsApp only
        expect(sendMock).not.toHaveBeenCalled(); // no FCM leg for a guest
    });
});

/* ------------------------------------------------------------------ */
/* #61 hotfix — FCM send timeout (checkout-path hang)                  */
/* ------------------------------------------------------------------ */

describe('#61 hotfix — FCM send timeout (firebase-admin messaging.send has no AbortSignal)', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it('a never-resolving messaging.send resolves via the 15s race — the caller (checkout awaits this inline) can never hang forever', async () => {
        jest.useFakeTimers();
        const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            mockedConfigured.mockReturnValue(true);
            mockMessaging(jest.fn().mockReturnValue(new Promise(() => {}))); // hung FCM connection
            mockSupabase({ tokenRows: [{ id: 't1', token: 'a'.repeat(140) }] });

            const pending = NotificationSender.sendPushToUser('user-1', { title: 'T', body: 'B' });
            await jest.advanceTimersByTimeAsync(15_000);
            await expect(pending).resolves.toBeUndefined(); // fail-soft, caller freed
        } finally {
            warnSpy.mockRestore();
        }
    });

    it('a timed-out send KEEPS the token (timeout is not an unregistered verdict) and warns non-fatally', async () => {
        jest.useFakeTimers();
        const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            mockedConfigured.mockReturnValue(true);
            mockMessaging(jest.fn().mockReturnValue(new Promise(() => {})));
            const { deleteMock } = mockSupabase({ tokenRows: [{ id: 't1', token: 'a'.repeat(140) }] });

            const pending = NotificationSender.sendPushToUser('user-1', { title: 'T', body: 'B' });
            await jest.advanceTimersByTimeAsync(15_000);
            await pending;

            expect(deleteMock).not.toHaveBeenCalled();
            expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('timed out'));
        } finally {
            warnSpy.mockRestore();
        }
    });

    it('a fast send resolves on the happy path without firing the timer', async () => {
        mockedConfigured.mockReturnValue(true);
        mockMessaging(jest.fn().mockResolvedValue('msg-id'));
        mockSupabase({ tokenRows: [{ id: 't1', token: 'a'.repeat(140) }] });

        await expect(
            NotificationSender.sendPushToUser('user-1', { title: 'T', body: 'B' })
        ).resolves.toBeUndefined();
    });
});
