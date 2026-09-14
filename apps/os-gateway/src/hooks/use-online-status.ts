"use client";

import { useEffect, useState } from "react";

/**
 * useOnlineStatus — Web-native connectivity signal (M-5, issue #51).
 *
 * `navigator.onLine` + the online/offline events. Zero dependencies by
 * design (debate-approved amendment O4). Coarse by nature — it says
 * "network interface up", not "backend reachable" — which is exactly the
 * right semantics for disabling money mutations conservatively and
 * rendering the "Viewing cached catalog" banner.
 */
export function useOnlineStatus(): boolean {
    const [isOnline, setIsOnline] = useState(true);

    useEffect(() => {
        // Sync once on mount — SSR renders optimistic-true, this corrects
        // before paint on genuinely offline devices.
        setIsOnline(navigator.onLine);

        const goOnline = () => setIsOnline(true);
        const goOffline = () => setIsOnline(false);

        window.addEventListener('online', goOnline);
        window.addEventListener('offline', goOffline);

        return () => {
            window.removeEventListener('online', goOnline);
            window.removeEventListener('offline', goOffline);
        };
    }, []);

    return isOnline;
}
