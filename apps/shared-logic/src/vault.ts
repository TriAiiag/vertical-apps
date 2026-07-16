import { HarvestPayload } from './types';
import { VaultAdapter, createNullAdapter } from './vault-adapter';

const VAULT_KEY = 'jayeone_vault';
let adapter: VaultAdapter = createNullAdapter();

export function setVaultAdapter(newAdapter: VaultAdapter) {
    adapter = newAdapter;
}

export async function getVault(): Promise<HarvestPayload[]> {
    return await adapter.get(VAULT_KEY) || [];
}

export async function saveToVault(payload: HarvestPayload): Promise<void> {
    const vault = await getVault();
    vault.push(payload);
    await adapter.set(VAULT_KEY, vault);
}

export async function updateVaultItem(id: string, updates: Partial<HarvestPayload>): Promise<void> {
    const vault = await getVault();
    const index = vault.findIndex(item => item.id === id);
    if (index !== -1) {
        vault[index] = { ...vault[index], ...updates };
        await adapter.set(VAULT_KEY, vault);
    }
}

export async function saveVault(vault: HarvestPayload[]): Promise<void> {
    await adapter.set(VAULT_KEY, vault);
}

export async function getPendingItems(): Promise<HarvestPayload[]> {
    const vault = await getVault();
    return vault.filter(item => item.status === 'queued');
}
