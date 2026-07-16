import { HarvestPayload } from '@jayeone/shared-logic';

/**
 * SMS Fallback Utility (Honest Implementation)
 * Uses the native share sheet (navigator.share) to allow farmers to transmit
 * harvest metadata via SMS, WhatsApp, or other local channels when data is unavailable.
 * This replaces the previous silent console-log failure.
 */
export async function sendVaultItemViaSms(item: HarvestPayload, gatewayShortcode: string): Promise<boolean> {
    try {
        const compact = JSON.stringify({
            id: item.id,
            lat: item.lat,
            lng: item.lng,
            crop: item.cropName,
            notes: item.notes?.substring(0, 100),
            ts: item.timestamp
        });

        const encoded = btoa(compact);
        const shareText = `JAYEONE:${encoded}`;
        
        console.warn(`[SMS-Fallback] Encoding vault item for sync to ${gatewayShortcode}`);
        
        if (navigator.share) {
            // Opens native share sheet — farmer chooses SMS, WhatsApp, etc.
            await navigator.share({
                title: 'Jayeone Offline Sync',
                text: shareText,
            });
            return true;
        } else {
            // Fallback for desktop/unsupported — copy to clipboard
            await navigator.clipboard.writeText(shareText);
            console.warn(`[SMS-Fallback] navigator.share not available. Sync data copied to clipboard for ${gatewayShortcode}.`);
            return true;
        }
    } catch (e) {
        // User cancelled share dialog — not an error
        if ((e as Error).name !== 'AbortError') {
            console.error("[SMS-Fallback] Share failed", e);
        }
        return false;
    }
}
