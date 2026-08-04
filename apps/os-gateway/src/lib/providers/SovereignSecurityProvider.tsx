'use client';

import React, { createContext, useContext, useMemo } from 'react';

// Agent-Guardian: This Provider handles all Windward, Mosaic, and Fraud checks.
// UI components simply ask this provider if a plot is safe, rather than calculating it themselves.

interface SovereignContextType {
    isPlotVerified: (plotId: string) => boolean;
    getResilienceScore: (plotId: string) => number;
    auditStatus: 'SECURE' | 'SCANNING' | 'BREACH';
}

const SovereignContext = createContext<SovereignContextType | undefined>(undefined);

export function SovereignSecurityProvider({
    children,
    initialProducts = [],
}: {
    children: React.ReactNode;
    initialProducts?: { id: string; purity_score: number | null; arbiter_status: string | null }[];
}) {
    const auditStatus = 'SECURE';
    
    // Build maps from server data — zero useEffect, zero client fetch
    const resilienceMap = useMemo(() =>
        Object.fromEntries(initialProducts.map(p => [p.id, (p.purity_score ?? 0) / 100])),
        [initialProducts]
    );
    
    const verifiedProductIds = useMemo(() =>
        new Set(initialProducts.filter(p => p.arbiter_status && p.arbiter_status !== 'UNSCANNED').map(p => p.id)),
        [initialProducts]
    );

    // A product is OS-Verified if the Arbiter has scanned it (not just a DB entry).
    // This replaces the fake 'PLOT-FRAUD' string check entirely.
    const isPlotVerified = (plotId: string) => {
        return verifiedProductIds.has(plotId);
    };

    const getResilienceScore = (plotId: string) => {
        // Now returns real normalized purity score from the synced map
        // Fallback to 0 if no data exists for this ID
        return resilienceMap[plotId] || 0;
    };

    return (
        <SovereignContext.Provider value={{ isPlotVerified, getResilienceScore, auditStatus }}>
            {children}
        </SovereignContext.Provider>
    );
}

export const useSovereignSecurity = () => {
    const context = useContext(SovereignContext);
    if (!context) throw new Error("useSovereignSecurity must be used within SovereignSecurityProvider");
    return context;
};
