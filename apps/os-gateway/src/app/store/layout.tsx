import { MarketplaceProvider } from '@/lib/providers/MarketplaceProvider';

export default function StoreLayout({ children }: { children: React.ReactNode }) {
    return <MarketplaceProvider>{children}</MarketplaceProvider>;
}
