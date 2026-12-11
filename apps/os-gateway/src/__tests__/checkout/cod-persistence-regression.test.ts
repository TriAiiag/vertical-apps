import { OrderPersister } from '@/features/checkout/order-persister';
import { getSupabaseServerAdmin } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ getSupabaseServerAdmin: jest.fn() }));
jest.mock('@/lib/security/route-guards', () => ({
    getSupabaseServerClient: async () => ({
        auth: { getUser: async () => ({ data: { user: null } }) },
    }),
}), { virtual: true });
jest.mock('@/lib/integrations/fcm-admin', () => ({ isFcmConfigured: () => false }), { virtual: true });
jest.mock('@/lib/services/notification-sender', () => ({
    NotificationSender: { orderConfirmed: jest.fn().mockResolvedValue(undefined) },
}), { virtual: true });
jest.mock('@jayeone/shared-logic', () => ({
    formatMeasureQuantity: () => '1 kg',
}));

it('persists guest COD status and the retry key in the same checkout RPC', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: 'fixture-order', error: null });
    const from = jest.fn().mockReturnValue({
        update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: { message: 'Fixture secondary update failed' } }),
        }),
    });
    jest.mocked(getSupabaseServerAdmin).mockReturnValue(
        { rpc, from } as unknown as ReturnType<typeof getSupabaseServerAdmin>,
    );

    const orderId = await OrderPersister.persistOrder({
        customerName: 'Fixture buyer',
        customerPhone: '0000000000',
        customerAddress: 'Fixture address',
        totalAmount: 10000,
        farmerTip: 0,
        razorpayOrderId: null,
        requestIp: '127.0.0.1',
        items: [{ product_id: 'fixture-item', quantity: 1, price_locked: 10000, name: 'Fixture item' }],
        clusterId: null,
        paymentMethod: 'COD',
        idempotencyKey: 'fixture-retry-key',
    });

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][1]).toMatchObject({
        p_payment_method: 'COD',
        p_payment_status: 'COD_PENDING',
        p_idempotency_key: 'fixture-retry-key',
        p_razorpay_order_id: null,
    });
    expect(rpc.mock.calls[0][0]).toBe('process_guest_checkout');
    expect(from).not.toHaveBeenCalled();
    expect(orderId).toBe('fixture-order');
});
