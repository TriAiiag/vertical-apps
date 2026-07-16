import { getSupabaseServerAdmin } from '../supabase';
import { OverrideStorePort, OverrideAuditLog } from '../ports/override-store-port';

export class SupabaseOverrideStore implements OverrideStorePort {
    async saveOverride(log: OverrideAuditLog): Promise<void> {
        const supabase = getSupabaseServerAdmin();
        const { error } = await supabase.from('admin_overrides').insert(log);
        
        if (error) {
            console.error('[SupabaseOverrideStore] Failed to save override:', error);
            throw error;
        }
    }
}
