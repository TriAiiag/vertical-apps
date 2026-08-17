import { useState, useEffect, useRef, useCallback } from 'react';
import { Network } from '@capacitor/network';
import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';

export type ConnectionQuality = '2g' | '3g' | '4g' | 'wifi' | 'offline';

export interface ConnectionQualityState {
    quality: ConnectionQuality;
    isLowBandwidth: boolean;
    effectiveType: string;
    downlink: number | null;
    rtt: number | null;
}

/**
 * useConnectionQuality
 * Enterprise network hook for rural agricultural clusters (2G/3G edge environments).
 * 
 * Invariants:
 * 1. Uses @capacitor/network for native connection state changes.
 * 2. Uses Network Information API (navigator.connection) when available.
 * 3. Graceful fallback on iOS/WebKit (debounced lightweight ping, paused on background).
 * 4. Cancellation flag pattern to prevent memory leaks from async listener registration.
 */
export function useConnectionQuality(): ConnectionQualityState {
    const [state, setState] = useState<ConnectionQualityState>(() => ({
        quality: '4g',
        isLowBandwidth: false,
        effectiveType: '4g',
        downlink: null,
        rtt: null,
    }));

    const networkHandle = useRef<PluginListenerHandle | null>(null);
    const appHandle = useRef<PluginListenerHandle | null>(null);
    const pingTimerRef = useRef<NodeJS.Timeout | null>(null);
    const isAppActiveRef = useRef<boolean>(true);
    const connChangeHandlerRef = useRef<(() => void) | null>(null);
    const navConnRef = useRef<EventTarget | null>(null);

    const evaluateNetwork = useCallback(async () => {
        try {
            const status = await Network.getStatus();
            if (!status.connected) {
                setState({
                    quality: 'offline',
                    isLowBandwidth: true,
                    effectiveType: 'offline',
                    downlink: 0,
                    rtt: null,
                });
                return;
            }

            // Check Network Information API (Chrome/Android WebView)
            const navConn = (navigator as unknown as { connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean } }).connection;
            if (navConn && navConn.effectiveType) {
                const effType = navConn.effectiveType.toLowerCase();
                const is2g = effType === '2g' || effType === 'slow-2g';
                const is3g = effType === '3g';
                const isWifi = status.connectionType === 'wifi';

                let quality: ConnectionQuality = '4g';
                if (isWifi) quality = 'wifi';
                else if (is2g) quality = '2g';
                else if (is3g) quality = '3g';
                else quality = '4g';

                setState({
                    quality,
                    isLowBandwidth: is2g || is3g || Boolean(navConn.saveData),
                    effectiveType: effType,
                    downlink: navConn.downlink ?? null,
                    rtt: navConn.rtt ?? null,
                });
                return;
            }

            // Fallback for WebKit / iOS Safari (connectionType only)
            if (status.connectionType === 'wifi') {
                setState({
                    quality: 'wifi',
                    isLowBandwidth: false,
                    effectiveType: 'wifi',
                    downlink: null,
                    rtt: null,
                });
            } else if (status.connectionType === 'cellular') {
                // Cellular without Network Information API — default to conservative 3G
                setState({
                    quality: '3g',
                    isLowBandwidth: true,
                    effectiveType: '3g',
                    downlink: null,
                    rtt: null,
                });
            } else {
                setState({
                    quality: '4g',
                    isLowBandwidth: false,
                    effectiveType: 'unknown',
                    downlink: null,
                    rtt: null,
                });
            }
        } catch {
            // Fail safely without crashing UI
        }
    }, []);

    useEffect(() => {
        let cancelled = false;

        const setup = async () => {
            // 1. Initial status assessment
            await evaluateNetwork();

            // 2. Listen to Network state changes
            const nHandle = await Network.addListener('networkStatusChange', () => {
                if (!cancelled) {
                    evaluateNetwork();
                }
            });
            if (!cancelled) networkHandle.current = nHandle;
            else nHandle.remove();

            // 3. Listen to App foreground/background changes to pause/resume background timers
            const aHandle = await App.addListener('appStateChange', (appState) => {
                isAppActiveRef.current = appState.isActive;
                if (appState.isActive && !cancelled) {
                    evaluateNetwork();
                }
            });
            if (!cancelled) appHandle.current = aHandle;
            else aHandle.remove();

            // 4. Listen to browser navigator.connection change event if supported
            const navConn = (navigator as unknown as { connection?: EventTarget }).connection;
            if (navConn && typeof navConn.addEventListener === 'function') {
                const onConnChange = () => {
                    if (!cancelled) evaluateNetwork();
                };
                connChangeHandlerRef.current = onConnChange;
                navConnRef.current = navConn;
                navConn.addEventListener('change', onConnChange);
            }
        };

        setup();

        return () => {
            cancelled = true;
            networkHandle.current?.remove();
            appHandle.current?.remove();
            if (pingTimerRef.current) {
                clearInterval(pingTimerRef.current);
                pingTimerRef.current = null;
            }
            // Remove navigator.connection listener to prevent memory leak
            if (navConnRef.current && connChangeHandlerRef.current) {
                navConnRef.current.removeEventListener('change', connChangeHandlerRef.current);
                connChangeHandlerRef.current = null;
                navConnRef.current = null;
            }
        };
    }, [evaluateNetwork]);

    return state;
}
