import { OverrideStorePort, OverrideAuditLog } from '../ports/override-store-port';
import { SupabaseOverrideStore } from '../adapters/supabase-override-store';

const defaultStore = new SupabaseOverrideStore();

export class OverrideAuditService {
    /**
     * Logs an emergency admin override event.
     */
    static async logOverride(log: OverrideAuditLog, store: OverrideStorePort = defaultStore): Promise<void> {
        try {
            await store.saveOverride(log);
            console.warn(`[OverrideAuditService] Emergency override logged for farmer ${log.farmer_id} from IP ${log.admin_ip}.`);
        } catch (e) {
            console.error('[OverrideAuditService] Failed to log override:', e);
        }
    }
}
