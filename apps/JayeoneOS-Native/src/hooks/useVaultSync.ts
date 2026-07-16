import { useCallback } from 'react';
import { HarvestPayload, getVault, saveVault } from '@jayeone/shared-logic';
import { VaultSyncEngine } from '../lib/vault-sync-engine';

export function useVaultSync() {
    const syncVault = useCallback(async (
        handleAnalysis: (item: HarvestPayload) => Promise<{ synced: boolean; arbiterDecisionId?: string | null }>,
        setVaultContents: (updated: HarvestPayload[]) => void
    ) => {
        if (!navigator.onLine) return;
        
        const vaultAfterTransition = await VaultSyncEngine.moveCapturedToQueued(setVaultContents);
        await VaultSyncEngine.processPending(vaultAfterTransition, handleAnalysis, setVaultContents);
    }, []);

    const addToVault = useCallback(async (
        item: HarvestPayload,
        setVaultContents: (updated: HarvestPayload[]) => void
    ) => {
        const vault = await getVault();
        const updated = [item, ...vault];
        await saveVault(updated);
        setVaultContents(updated);
    }, []);

    return { syncVault, addToVault };
}
