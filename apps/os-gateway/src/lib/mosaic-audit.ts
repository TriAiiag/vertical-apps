import { getSupabase } from "./supabase";

export interface MosaicAuditRecord {
    batch_id: string;
    plot_id: string;
    farmer_id: string;
    tiles: {
        x: number;
        y: number;
        type: string;
        ndmi: number;
        nitrogen: string;
    }[];
    timestamp: string;
}

/**
 * Silently syncs 10x10m Mosaic boundary data to the immutable audit ledger.
 * This runs in the background and does not block the UI.
 */
export async function silentSyncMosaicAudit(record: MosaicAuditRecord) {
    try {
        const supabase = getSupabase();

        // Fire-and-forget background insert into the Supabase 'mosaic_audit_logs' table.
        // Even if this fails (e.g., offline mode), it does not disrupt the farmer's workflow
        // because this is an eventual-consistency immutable ledger.
        Promise.resolve(
            supabase
                .from('mosaic_audit_logs')
                .insert([
                    {
                        batch_id: record.batch_id,
                        plot_id: record.plot_id,
                        farmer_id: record.farmer_id,
                        tile_data: record.tiles,
                        recorded_at: record.timestamp
                    }
                ] as any)
        ).then(({ error }) => {
            if (error) console.error("[MosaicAudit] Silent sync failed:", error);
        }).catch((e: unknown) => {
            console.error("[MosaicAudit] Unhandled sync rejection:", e);
        });

    } catch (e) {
        console.warn("[MosaicAudit] Sync suppressed (non-blocking):", e);
    }
}
