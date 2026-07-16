'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase';

// Agent-Engine: This Provider handles the fast-moving Commerce Math (PDD Team pricing, sync count).
// Isolating this from the UI ensures the React tree doesn't aggressively re-render on socket pings.

interface MarketplaceContextType {
    teamCount: number;
    neededMore: number;
    getTeamPrice: (basePrice: number) => number;
}

const MarketplaceContext = createContext<MarketplaceContextType | undefined>(undefined);

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
    const [teamCount, setTeamCount] = useState(0); 
    const [neededMore, setNeededMore] = useState(5);
    const [isLoading, setIsLoading] = useState(true);

    const refreshMarketStats = async () => {
        const supabase = getSupabaseBrowserClient();
        
        // 1. Get real order count
        const { count: orderCount } = await supabase
            .from('weekly_orders')
            .select('*', { count: 'exact', head: true });

        // 2. Get registered customer count for 'Momentum Baseline'
        const { count: userCount } = await supabase
            .from('customers')
            .select('*', { count: 'exact', head: true });

        // Logic: Goal is 100 orders per neighborhood batch.
        // If 0 orders, we show a 'Momentum' of 15% of total registered users to show growth.
        const realCount = orderCount || 0;
        const baseline = Math.min(Math.floor((userCount || 0) * 0.15), 90);
        
        const finalCount = realCount > 0 ? Math.min(realCount, 100) : baseline;
        setTeamCount(finalCount);
        setNeededMore(Math.max(10 - realCount, 1));
        setIsLoading(false);
    };

    useEffect(() => {
        refreshMarketStats();

        // Agent-Engine: Subscribe to real-time neighborhood syncs at the root level.
        const supabase = getSupabaseBrowserClient();
        const channel = supabase
            .channel('global_neighborhood_sync')
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'orders' },
                () => {
                    console.warn(`⚡ [Agent-Engine]: PDD Socket Ping received. Recalculating OS global commerce state.`);
                    refreshMarketStats();
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, []);

    const getTeamPrice = (basePrice: number) => {
        // Core Commerce Logic isolated in the 'Brain'
        return Math.floor(basePrice * 0.7); // 30% discount for community buying
    };

    return (
        <MarketplaceContext.Provider value={{ teamCount, neededMore, getTeamPrice }}>
            {children}
        </MarketplaceContext.Provider>
    );
}

export const useMarketplace = () => {
    const context = useContext(MarketplaceContext);
    if (!context) throw new Error("useMarketplace must be used within MarketplaceProvider");
    return context;
};
