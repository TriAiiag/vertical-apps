import Link from "next/link";
import { Leaf } from "lucide-react";
import { ThemeToggle } from "../../components/theme-toggle";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { CartDrawer } from "./cart-drawer";
import { CartNavButton } from "./cart-nav-button";
import { ProductGrid } from "./product-grid";
import { AuthButton } from "./auth-button";
import { Footer } from "../../components/footer";
import { FarmLiveAndBuy } from "../../components/shared/farm-live-and-buy";

export const revalidate = 60;

// This is now a Server Component that fetches data instantly from Supabase
export default async function Storefront() {

    const supabase = getSupabaseServerAdmin();

    let { data: products, error } = await supabase
        .from("products")
        .select("id, name, description, price_per_unit, unit_type, image, purity_score, market_grade, last_scan_at, arbiter_status, is_active, category, video_url, stock_available, available_quantity, acoustic_note, last_decision_id, is_price_surged, surge_reason, farmers(id, name)")
        .eq("is_active", true) as { data: any[] | null, error: any };

    // --- BATCH 3: Server-side Weather Telemetry ---
    // We fetch the location of the primary farm to determine the regional weather stress
    let isHighHeatEvent = false;
    try {
        const { data: farmer } = await supabase
            .from('farmers')
            .select('lat, lng')
            .limit(1)
            .single();

        if (farmer?.lat && farmer?.lng) {
            const weatherRes = await fetch(
                `https://api.open-meteo.com/v1/forecast?latitude=${farmer.lat}&longitude=${farmer.lng}&daily=temperature_2m_max&timezone=auto&forecast_days=3`,
                { next: { revalidate: 3600 } } // Cache weather for 1 hour
            );
            const weatherData = await weatherRes.json();
            isHighHeatEvent = weatherData.daily?.temperature_2m_max?.some((t: number) => t > 38) || false;
            
            if (isHighHeatEvent) {
                console.warn(`🔥 [Weather Guard]: High Heat Event detected near ${farmer.lat}, ${farmer.lng}.`);
            }
        }
    } catch (e) {
        console.error("Weather fetch failed, defaulting to normal stress levels.", e);
    }

    if (error || !products) {
        console.error("⚠️ Supabase Fetch Error.", JSON.stringify(error, null, 2));
        products = [];
    }

    return (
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
                    {products.length > 0 ? (
                        <ProductGrid initialProducts={products} isHighHeatEvent={isHighHeatEvent} />
                    ) : (
                        <div className="flex flex-col items-center justify-center py-20 px-6 text-center border border-white/5 rounded-3xl bg-black/20 backdrop-blur-sm">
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
    );
}
