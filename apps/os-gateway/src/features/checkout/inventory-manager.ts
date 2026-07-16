import { getSupabaseServerAdmin } from "@/lib/supabase";

export class InventoryManager {
    /**
     * Helper to restore inventory if a high-level transaction fails outside the RPC.
     */
    static async restoreReservedInventory(
        reservedItems: Array<{ product_id: string; quantity: number }>,
        ip: string
    ) {
        const supabase = getSupabaseServerAdmin();
        for (const item of reservedItems) {
            try {
                const { data: released, error: releaseErr } = await supabase.rpc("release_inventory", {
                    p_product_id: item.product_id,
                    p_quantity: item.quantity,
                });
                if (releaseErr) {
                    console.error(`[InventoryManager] Rollback RPC failed for ${item.product_id}. Error:`, releaseErr);
                    continue;
                }
                if (!released) {
                    console.error(`[InventoryManager] Rollback RPC returned false (not released) for ${item.product_id}.`);
                    continue;
                }

            } catch (rollbackErr) {
                console.error(`[InventoryManager] Rollback exception for ${item.product_id}. IP: ${ip}`, rollbackErr);
            }
        }
    }
}
