import { MarketplaceProvider } from '@/lib/providers/MarketplaceProvider';
import { OfflineBanner } from '@/components/store/offline-banner';

export default function StoreLayout({ children }: { children: React.ReactNode }) {
    return (
        <MarketplaceProvider>
            <OfflineBanner />
            {children}
        </MarketplaceProvider>
    );
}
