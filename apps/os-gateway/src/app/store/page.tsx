import Link from "next/link";
import { Leaf } from "lucide-react";
import { ThemeToggle } from "../../components/theme-toggle";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { CartDrawer } from "./cart-drawer";
import { VoiceCartAssistant } from "./voice-cart-assistant";
import { CartNavButton } from "./cart-nav-button";
import { ProductGrid } from "./product-grid";
import { AuthButton } from "./auth-button";
import { Footer } from "../../components/footer";
import { FarmLiveAndBuy } from "../../components/shared/farm-live-and-buy";
import { SovereignSecurityProvider } from '@/lib/providers/SovereignSecurityProvider';

export const revalidate = 60;

// Truth Pass (issue #103, Phase 0e): FALLBACK_PRODUCTS is DELETED.
// The old fallback shipped fictional farmers ("Ramesh Patel", "Ananya
// Sharma"), fabricated purity scores (99.4/99.8) and stock photos whenever
// the catalog query degraded or came back empty — a fabrication factory on
// the most-visited page. An empty catalog now renders the honest empty
// state below ("The Market is Getting Ready").

// This is now a Server Component that fetches data instantly from Supabase
export default async function Storefront() {

    const supabase = getSupabaseServerAdmin();

    const [productResult, weatherData] = await Promise.all([
        supabase.from('products').select(`
            id, name, name_telugu, description, price_per_unit, unit, image,
            purity_score, market_grade, last_scan_at, arbiter_status,
            is_active, category, video_url, stock_available,
            available_quantity, acoustic_note, last_decision_id,
            is_price_surged, surge_reason, created_at, farmers(id, name)
        `)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        // W1 r164-D1 (F-C1): PAGE_SIZE=16 on the API — SSR fetching 24
        // meant the client's first "Load More" (page 1 = rows 16–31)
        // re-appended rows 16–23: 8 duplicated products, arithmetic-provable.
        // SSR now fetches exactly one API page, and the 'id' tiebreaker
        // mirrors the RPC's deterministic (created_at DESC, id DESC) order.
        .order('id', { ascending: false })
        .limit(16),

        (async () => {
            try {
                const { data: farmer } = await supabase
                    .from('farmers')
                    .select('lat, lng')
                    .not('lat', 'is', null)
                    .limit(1).single();
                if (!farmer?.lat || !farmer?.lng) return null;
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 1500);
                try {
                    const res = await fetch(
                        `https://api.open-meteo.com/v1/forecast?latitude=${farmer.lat}&longitude=${farmer.lng}&daily=temperature_2m_max&timezone=auto&forecast_days=3`,
                        { next: { revalidate: 3600 }, signal: controller.signal }
                    );
                    return res.ok ? res.json() : null;
                } finally {
                    clearTimeout(timeoutId);
                }
            } catch { return null; }
        })()
    ]);

    const { data: products } = productResult;
    const isHighHeatEvent = weatherData?.daily?.temperature_2m_max?.some(
        (t: number) => t > 38) ?? false;
    // Truth Pass: no fabricated fallback — pass through the real catalog,
    // empty included. The empty state below handles the rest.
    const safeProducts = products ?? [];

    return (
        <SovereignSecurityProvider initialProducts={safeProducts.map((p: any) => ({
            id: p.id,
            purity_score: p.purity_score,
            arbiter_status: p.arbiter_status,
        }))}>
        <div className="min-h-screen bg-neutral-950 font-sans text-neutral-50 selection:bg-emerald-500 selection:text-white pb-24 relative overflow-hidden">
            {/* Subtle background gradient */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-900/10 via-neutral-950 to-neutral-950 pointer-events-none" />

            {/* ===== AMAZON-STYLE STICKY HEADER ===== */}
            <header className="sticky top-0 w-full bg-neutral-950/90 border-b border-white/10 backdrop-blur-2xl z-50">
                {/* Top bar */}
                <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-4">
                    {/* Logo - always visible */}
                    <Link href="/" className="flex items-center gap-2 shrink-0">
                        <Leaf size={22} className="text-emerald-500" />
                        <span className="text-lg font-bold text-white tracking-tight">
                            Jayeone <span className="text-emerald-500">Farms</span>
                        </span>
                    </Link>

                    {/* Spacer */}
                    <div className="flex-1" />

                    {/* Right side actions */}
                    <div className="flex items-center gap-3">
                        <AuthButton />
                        <ThemeToggle />
                        <CartNavButton />
                    </div>
                </div>
            </header>

            <CartDrawer />

            {/* 🎙️ M-3 (issue #44): Telugu voice cart — FloatingMic + te-IN Web
                Speech + /api/store/voice-command against the visible catalog */}
            <VoiceCartAssistant products={safeProducts} />

            {/* ===== PRODUCTS START IMMEDIATELY (like Amazon/PDD) ===== */}
            <main className="z-10 max-w-7xl mx-auto px-4 sm:px-6 mt-6 relative space-y-12">
                {/* 🔴 LIVE COMMERCE COMPONENT */}
                <section>
                    <FarmLiveAndBuy />
                </section>

                <section>
                    <h2 className="text-xl font-black text-white tracking-tight mb-6">
                        Fresh From All Farms
                    </h2>
                    {safeProducts.length > 0 ? (
                        <ProductGrid initialProducts={safeProducts} isHighHeatEvent={isHighHeatEvent} />
                    ) : (
                        <div className="flex flex-col items-center justify-center py-20 px-6 text-center border border-white/5 rounded-3xl bg-black/20 backdrop-blur-sm" data-testid="empty-store">
                            <div className="w-16 h-16 bg-neutral-900 rounded-full flex items-center justify-center mb-4 border border-white/5 shadow-inner">
                                <Leaf size={24} className="text-neutral-500" />
                            </div>
                            <h3 className="text-xl font-bold text-white mb-2">The Market is Getting Ready</h3>
                            <p className="text-neutral-400 max-w-md text-sm leading-relaxed">
                                Our farmers are currently harvesting. Verified produce will appear here soon.
                            </p>
                        </div>
                    )}
                </section>
            </main>

            {/* Footer */}
            <Footer />
        </div>
        </SovereignSecurityProvider>
    );
}
