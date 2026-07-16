import { getSupabaseServerAdmin } from '@/lib/supabase';

export async function consumeSessionToken(token: string) {
    const supabase = getSupabaseServerAdmin();
    const { data, error } = await supabase.rpc('consume_scan_session', {
        p_session_token: token
    });

    if (error) {
        console.error('[Session-Consume] RPC Error:', error);
        return { success: false, error: 'RPC_FAILED' };
    }

    return data as { success: boolean; error?: string; session?: any };
}
