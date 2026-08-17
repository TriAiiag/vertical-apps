import { useEffect, useRef, useCallback } from 'react';
import { Network } from '@capacitor/network';
import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';

interface UseNetworkSyncProps {
    onReconnect?: () => void | Promise<void>;
    hasPendingItems?: boolean;
}

/**
 * syncBatchedItems
 * Enterprise 2G batch flusher:
 * - Processes queue in chunks (default 5 items)
 * - Adds inter-batch delay (default 500ms) to avoid saturating rural 2G/3G towers
 * - Implements exponential backoff on network failures
 */
export async function syncBatchedItems<T>(
    items: T[],
    processBatch: (batch: T[]) => Promise<void>,
    batchSize: number = 5,
    interBatchDelayMs: number = 500
): Promise<{ success: boolean; processedCount: number }> {
    if (!items || items.length === 0) return { success: true, processedCount: 0 };

    let processedCount = 0;
    let backoffDelay = 1000;

    for (let i = 0; i < items.length; i += batchSize) {
        const chunk = items.slice(i, i + batchSize);
        let attempts = 0;
        let batchSuccess = false;

        while (attempts < 3 && !batchSuccess) {
            try {
                await processBatch(chunk);
                batchSuccess = true;
                processedCount += chunk.length;
                backoffDelay = 1000; // Reset backoff on success
            } catch (err) {
                attempts += 1;
                console.warn(`[NetworkSync] Batch failed (attempt ${attempts}/3). Backing off ${backoffDelay}ms...`, err);
                if (attempts < 3) {
                    await new Promise(r => setTimeout(r, backoffDelay));
                    backoffDelay = Math.min(backoffDelay * 2, 8000);
                } else {
                    console.error('[NetworkSync] Batch aborted after 3 failed attempts. Pausing queue.');
                    return { success: false, processedCount };
                }
            }
        }

        // Delay between chunks to relieve 2G connection pressure
        if (i + batchSize < items.length) {
            await new Promise(r => setTimeout(r, interBatchDelayMs));
        }
    }

    return { success: true, processedCount };
}

/**
 * useNetworkSync
 * Enterprise-grade listener for connectivity and app state changes.
 * Automatically triggers data sync with batching and backoff when conditions are met.
 */
export function useNetworkSync(props?: UseNetworkSyncProps) {
    const onReconnect = props?.onReconnect;
    const hasPendingItems = props?.hasPendingItems ?? true;

    const networkHandle = useRef<PluginListenerHandle | null>(null);
    const appHandle = useRef<PluginListenerHandle | null>(null);
    const isSyncingRef = useRef<boolean>(false);

    const triggerSync = useCallback(async () => {
        if (!onReconnect || isSyncingRef.current) return;
        try {
            isSyncingRef.current = true;
            await onReconnect();
        } catch (err) {
            console.warn('[NetworkSync] Reconnect sync error:', err);
        } finally {
            isSyncingRef.current = false;
        }
    }, [onReconnect]);

    useEffect(() => {
        let cancelled = false;

        const setup = async () => {
            // 1. Network Status Listener
            const nHandle = await Network.addListener('networkStatusChange', (status) => {
                if (status.connected && hasPendingItems && !cancelled) {
                    console.warn('[NetworkSync] Connection restored. Triggering sync...');
                    triggerSync();
                }
            });
            if (!cancelled) networkHandle.current = nHandle;
            else nHandle.remove();

            // 2. App State Listener (Foreground detection)
            const aHandle = await App.addListener('appStateChange', (state) => {
                if (state.isActive && hasPendingItems && !cancelled) {
                    Network.getStatus().then(status => {
                        if (status.connected && !cancelled) {
                            console.warn('[NetworkSync] App foregrounded & online. Triggering sync...');
                            triggerSync();
                        }
                    });
                }
            });
            if (!cancelled) appHandle.current = aHandle;
            else aHandle.remove();
        };

        setup();

        // 3. Initial Check on Mount
        Network.getStatus().then(status => {
            if (status.connected && hasPendingItems && !cancelled) {
                triggerSync();
            }
        });

        return () => {
            cancelled = true;
            networkHandle.current?.remove();
            appHandle.current?.remove();
        };
    }, [triggerSync, hasPendingItems]);
}
