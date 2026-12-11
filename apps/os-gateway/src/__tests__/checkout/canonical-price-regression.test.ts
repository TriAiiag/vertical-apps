import { PriceResolver } from '@/features/checkout/price-resolver';
import { getSupabaseServerAdmin } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ getSupabaseServerAdmin: jest.fn() }));

it('keeps the canonical checkout price when given the retired team-price selector', async () => {
    const catalog = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        in: jest.fn().mockResolvedValue({
            data: [{ id: 'fixture-item', price_per_unit: 10000, available_quantity: 50, unit: 'kg' }],
            error: null,
        }),
    };
    jest.mocked(getSupabaseServerAdmin).mockReturnValue(
        catalog as unknown as ReturnType<typeof getSupabaseServerAdmin>,
    );
    const items = [{
        id: 'fixture-item', name: 'Fixture item', quantity: 1,
        individualPrice: 10000, teamPrice: 7000,
    }];

    // The historical resolver used the second argument to select a discounted price.
    const result = await Reflect.apply(PriceResolver.resolvePrices, PriceResolver, [items, true]);

    expect(result.orderItemsValidated[0].price_locked).toBe(10000);
    expect(result.serverComputedTotal).toBe(10000);
});
