"use client";

import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/use-online-status";

/**
 * OfflineBanner — "Viewing cached catalog" honesty strip (M-5, O4).
 *
 * Renders across the store when `navigator.onLine` flips false. The catalog
 * underneath is served by the consolidated SW's Stale-While-Revalidate
 * cache (GET /api/public/products only — D1/D2); checkout is disabled in
 * cart-drawer.tsx while offline (T2). The banner says exactly what is
 * happening: cached data, connect for live prices and payment.
 */
export function OfflineBanner() {
    const isOnline = useOnlineStatus();

    if (isOnline) return null;

    return (
        <div
            role="status"
            aria-live="polite"
            className="sticky top-0 z-50 flex w-full items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-amber-500 backdrop-blur"
        >
            <WifiOff size={12} aria-hidden="true" />
            Viewing cached catalog — connect to the internet for live prices &amp; checkout
        </div>
    );
}
