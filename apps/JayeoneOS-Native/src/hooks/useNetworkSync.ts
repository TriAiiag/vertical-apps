import { useEffect, useRef } from 'react';
import { Network } from '@capacitor/network';
import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';

interface UseNetworkSyncProps {
    onReconnect: () => void;
    hasPendingItems: boolean;
}

/**
 * useNetworkSync
 * Enterprise-grade listener for connectivity and app state changes.
 * Automatically triggers data sync when conditions are met.
 */
export function useNetworkSync({ onReconnect, hasPendingItems }: UseNetworkSyncProps) {
    const networkHandle = useRef<PluginListenerHandle | null>(null);
    const appHandle = useRef<PluginListenerHandle | null>(null);

    useEffect(() => {
        let cancelled = false;

        const setup = async () => {
            // 1. Network Status Listener
            const nHandle = await Network.addListener('networkStatusChange', (status) => {
                console.warn('[NetworkSync] Connection changed:', status.connected);
                if (status.connected && hasPendingItems) {
                    console.warn('[NetworkSync] Connection restored. Triggering sync...');
                    onReconnect();
                }
            });
            if (!cancelled) networkHandle.current = nHandle;
            else nHandle.remove();

            // 2. App State Listener (Foreground detection)
            const aHandle = await App.addListener('appStateChange', (state) => {
                console.warn('[NetworkSync] App state changed:', state.isActive);
                if (state.isActive && hasPendingItems) {
                    Network.getStatus().then(status => {
                        if (status.connected) {
                            console.warn('[NetworkSync] App foregrounded & online. Triggering sync...');
                            onReconnect();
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
            if (status.connected && hasPendingItems) {
                onReconnect();
            }
        });

        return () => {
            cancelled = true;
            networkHandle.current?.remove();
            appHandle.current?.remove();
        };
        // NOTE: hasPendingItems is intentionally in the dependency array.
        // This re-registers listeners whenever sync state changes, ensuring
        // the closure always has the latest value. This is correct behavior.
    }, [onReconnect, hasPendingItems]);
}
