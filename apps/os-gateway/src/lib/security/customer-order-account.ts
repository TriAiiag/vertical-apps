import { NextResponse } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import type { getSupabaseServerClient } from '@/lib/security/route-guards';

export async function getCustomerOrderAccount(
    client: Awaited<ReturnType<typeof getSupabaseServerClient>>,
    userId: string,
) {
    const { data, error } = await client.from('customers')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle();

    return error ? orderReadError('customer lookup') : data;
}

export function orderReadError(operation: string) {
    console.error('[Customer orders] Failed operation:', operation);
    return apiError('ఆర్డర్ వివరాలను తెరవలేకపోయాం. మళ్లీ ప్రయత్నించండి. / Could not load orders. Please try again.');
}

export function privateOrderResponse(data: Record<string, unknown> | NextResponse) {
    const response = data instanceof NextResponse ? data : apiSuccess(data);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
}
