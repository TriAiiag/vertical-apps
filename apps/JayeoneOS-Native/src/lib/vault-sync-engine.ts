import { HarvestPayload, getVault, saveVault } from '@jayeone/shared-logic';

export interface SyncResult {
    syncedIds: string[];
    failedIds: string[];
}

/**
 * VaultSyncEngine
 * Deterministic logic for syncing offline captures to the Jayeone Cloud.
 */
export const VaultSyncEngine = {
    async moveCapturedToQueued(setVaultContents?: (vault: HarvestPayload[]) => void) {
        let vault = await getVault();
        const captured = vault.filter(item => item.status === 'captured');
        
        if (captured.length > 0) {
            vault = vault.map(v => v.status === 'captured' ? { ...v, status: 'queued' as const } : v);
            await saveVault(vault);
            if (setVaultContents) setVaultContents(vault);
            console.warn(`[VaultSyncEngine] Moved ${captured.length} items to Queued.`);
        }
        return vault;
    },

    async processPending(
        vault: HarvestPayload[],
        handleAnalysis: (item: HarvestPayload) => Promise<{ synced: boolean; arbiterDecisionId?: string | null }>,
        setVaultContents?: (vault: HarvestPayload[]) => void
    ): Promise<SyncResult> {
        const pending = vault.filter(item => item.status === 'queued' || item.status === 'failed_retryable');
        const result: SyncResult = { syncedIds: [], failedIds: [] };
        
        if (pending.length === 0) return result;

        console.warn(`[VaultSyncEngine] Processing ${pending.length} items...`);
        let hasChanges = false;
        let currentVault = [...vault];

        for (const item of pending) {
            const currentRetryCount = item.retry_count || 0;
            if (currentRetryCount >= 3) {
                console.warn(`[VaultSyncEngine] Item ${item.id} exceeded retry limit.`);
                result.failedIds.push(item.id);
                continue;
            }

            try {
                const syncResult = await handleAnalysis(item);
                if (syncResult.synced) {
                    currentVault = currentVault.map(v => v.id === item.id ? { 
                        ...v, 
                        status: 'synced' as const,
                        // 🔧 FEATURE #5 FIX: Do NOT increment retry_count on success.
                        // Previously this incremented on success, so a synced item
                        // that got re-processed (e.g., re-sync after server data loss)
                        // would hit retry_count >= 3 and be marked failed — data loss.
                        retry_count: v.retry_count || 0,
                        metadata: {
                            ...v.metadata,
                            // ✅ Persist the Arbiter decision ID so vault-to-listing can use it
                            arbiter_decision_id: syncResult.arbiterDecisionId ?? null
                        }
                    } : v);
                    result.syncedIds.push(item.id);
                } else {
                    currentVault = currentVault.map(v => v.id === item.id ? { ...v, status: 'failed_retryable' as const, retry_count: (v.retry_count || 0) + 1 } : v);
                    result.failedIds.push(item.id);
                }
                hasChanges = true;
            } catch (e) {
                console.error(`[VaultSyncEngine] Error processing ${item.id}`, e);
                currentVault = currentVault.map(v => v.id === item.id ? { ...v, status: 'failed_retryable' as const, retry_count: (v.retry_count || 0) + 1 } : v);
                result.failedIds.push(item.id);
                hasChanges = true;
            }
        }

        if (hasChanges) {
            await saveVault(currentVault);
            if (setVaultContents) setVaultContents(currentVault);
        }

        return result;
    }
};
