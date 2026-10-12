import { OfflineBanner } from '@/components/store/offline-banner';

/**
 * Truth Pass (issue #103, Batch D): MarketplaceProvider is UNMOUNTED.
 *
 * On every /store mount it fired two unbounded HEAD queries
 * (weekly_orders, customers), opened a realtime channel on the orders
 * table, and — when order count was 0 — fabricated a "Momentum Baseline"
 * of 15% of registered users so the (dead) PDD card could show growth.
 * Its only consumer, pdd-product-card.tsx, has zero importers. The
 * provider file is kept for reference but no longer mounts; delete both
 * with the PDD surface when the fast-follow PR lands.
 */
export default function StoreLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <OfflineBanner />
            {children}
        </>
    );
}
