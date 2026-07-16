/**
 * PHASE 4.9: HYBRID-VAULT INVENTORY MANAGER
 * Segregates inventory based on trust-handshake status.
 */

export interface InventoryItem {
    id: string;
    name: string;
    sourceNodeId: string;
    isVerifiedJayeone: boolean;
    batchId?: string;
    purityScore: number; // 0-1
}

export interface HybridStore {
    verifiedShelf: InventoryItem[];
    externalShelf: InventoryItem[];
}

/**
 * Categorizes a batch of items into the correct 'Shelf' for the store UI.
 */
export function categorizeInventory(items: InventoryItem[]): HybridStore {
    return {
        verifiedShelf: items.filter(item => item.isVerifiedJayeone && item.purityScore > 0.9),
        externalShelf: items.filter(item => !item.isVerifiedJayeone || item.purityScore <= 0.9)
    };
}

/**
 * Logic to strip branding from unverified items.
 */
export function sanitizeBrandDisplay(item: InventoryItem): string {
    if (item.isVerifiedJayeone) {
        return `💎 Jayeone Verified: ${item.name}`;
    }
    return `📦 External Source: ${item.name}`;
}
