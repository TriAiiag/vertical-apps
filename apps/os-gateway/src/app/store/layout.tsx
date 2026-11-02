import { OfflineBanner } from '@/components/store/offline-banner';

/**
 * Truth Pass (issue #103, Batch D → M1-b, r225f): MarketplaceProvider and
 * its only consumer pdd-product-card.tsx are DELETED. On every /store mount
 * the provider fired two unbounded HEAD queries (weekly_orders, customers),
 * opened a realtime channel on the orders table, and — when order count
 * was 0 — fabricated a "Momentum Baseline" of 15% of registered users so
 * the (dead) PDD card could show growth. The storefront layout now mounts
 * only the offline banner.
 */
export default function StoreLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <OfflineBanner />
            {children}
        </>
    );
}
