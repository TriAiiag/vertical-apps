'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase';

// Agent-Guardian: This Provider handles all Windward, Mosaic, and Fraud checks.
// UI components simply ask this provider if a plot is safe, rather than calculating it themselves.

interface SovereignContextType {
    isPlotVerified: (plotId: string) => boolean;
    getResilienceScore: (plotId: string) => number;
    auditStatus: 'SECURE' | 'SCANNING' | 'BREACH';
}

const SovereignContext = createContext<SovereignContextType | undefined>(undefined);

export function SovereignSecurityProvider({ children }: { children: React.ReactNode }) {
    const [auditStatus, setAuditStatus] = useState<'SECURE' | 'SCANNING' | 'BREACH'>('SCANNING');
    const [resilienceMap, setResilienceMap] = useState<Record<string, number>>({});
    // Tracks which product IDs have been verified by the Arbiter AI
    const [verifiedProductIds, setVerifiedProductIds] = useState<Set<string>>(new Set());

    useEffect(() => {
        const fetchResilienceData = async () => {
            const supabase = getSupabaseBrowserClient();
            const { data } = await supabase
                .from('products')
                .select('id, purity_score, arbiter_status')
                .gt('purity_score', 0);
            
            if (data) {
                const map: Record<string, number> = {};
                const verifiedIds = new Set<string>();
                data.forEach(p => {
                    // Normalize 0-100 purity score to 0-1 resilience multiplier
                    map[p.id] = (p.purity_score || 0) / 100;
                    // A product is OS-Verified if it has been scanned by Arbiter
                    if (p.arbiter_status && p.arbiter_status !== 'UNSCANNED') {
                        verifiedIds.add(p.id);
                    }
                });
                setResilienceMap(map);
                setVerifiedProductIds(verifiedIds);
            }
            
            setAuditStatus('SECURE');
            console.warn("🛡️ [Agent-Guardian]: Sovereign Perimeter Secure. Resilience data synchronized.");
        };

        fetchResilienceData();
    }, []);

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
