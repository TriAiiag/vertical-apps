"use client";

import { useState, useEffect, useRef } from "react";
import { Search, Sun } from "lucide-react";
import { PRODUCT_CATEGORIES } from "../../lib/nutrition-db";
import { CompactProductCard } from "./compact-product-card";
import { expandSearchTerms } from "@jayeone/shared-logic";

interface Product {
    id: string;
    name: string;
    name_telugu?: string;
    description: string;
    price_per_unit: number;
    unit: string;
    video_url: string;
    stock_available: number;
    available_quantity: number;
    category?: string;
    image?: string;
    health_benefits?: string[];
    purity_score?: number;
    market_grade?: 'A' | 'B' | 'C';
    last_scan_at?: string;
    arbiter_status?: string;
    is_price_surged?: boolean;
    surge_reason?: string | null;
    farmers?: { id: string, name: string };
    acoustic_note?: string | null;
    last_decision_id?: string | null;
}

/**
 * ProductGrid — Truth Pass rewrite (issue #103 unified P0, Batch C).
 *
 * Removed fabrications & dead code:
 *  - DiscoveryFeed mount (fabricated live-activity cards: index-math viewer
 *    counts, hardcoded "12 Farms Streaming", stock Vimeo loops, "1.2k"/"84"
 *    dead counters, self-navigating "Buy Now"). Its client-side
 *    farmers-table query also dies with it — that query is what made the
 *    farmers-table anon-read PII hole load-bearing.
 *  - The "Nutrient Command" toggle: isOptedIn read a localStorage key that
 *    NO code in the gateway ever writes, so for 100% of users the toggle
 *    could only empty the grid ("No optimized nutrient batches found.").
 *    Dead-by-construction UI — removed rather than wired; a real
 *    nutrition-matching feature needs a real opt-in writer first.
 *  - The mislabeled shared empty-state ("No optimized nutrient batches
 *    found." for every miss) — now honest and category-aware.
 *  - The "5x concentrated nutrition" / "5.0x Density Multiplier" resilience
 *    banner copy (a health claim pinned to a weather flag).
 */
export function ProductGrid({ initialProducts, isHighHeatEvent }: { initialProducts: Product[], isHighHeatEvent: boolean }) {
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("All");
    const [serverProducts, setServerProducts] = useState<Product[]>(initialProducts);
    const [page, setPage] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [fetchError, setFetchError] = useState(false);
    const abortRef = useRef<AbortController | null>(null);

    // Reset page when search or category changes
    useEffect(() => {
        setPage(0);
    }, [searchQuery, selectedCategory]);

    useEffect(() => {
        // If everything is default and page is 0, use initialProducts
        if (!searchQuery && selectedCategory === 'All' && page === 0) {
            setServerProducts(initialProducts);
            setHasMore(initialProducts.length >= 16);
            setFetchError(false);
            return;
        }

        // Cancel previous in-flight request
        if (abortRef.current) abortRef.current.abort();
        abortRef.current = new AbortController();

        const params = new URLSearchParams();
        if (searchQuery) params.set('q', searchQuery);
        if (selectedCategory !== 'All') params.set('category', selectedCategory);
        params.set('page', page.toString());

        fetch(`/api/public/products?${params}`, { signal: abortRef.current.signal })
            .then(r => r.json())
            .then(data => {
                if (data.products) {
                    setServerProducts(prev => page === 0 ? data.products : [...prev, ...data.products]);
                    setHasMore(data.hasMore);
                    setFetchError(false);
                }
            })
            .catch(err => {
                if (err.name !== 'AbortError') {
                    console.error('[ProductGrid] fetch failed:', err);
                    // Truth Pass: fetch failures are now VISIBLE (the old code
                    // silently kept the stale grid — a category switch could
                    // look like it "did nothing").
                    setFetchError(true);
                }
            });

        return () => { abortRef.current?.abort(); };
    }, [searchQuery, selectedCategory, page, initialProducts]);

    const filteredProducts = serverProducts.filter(product => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        const expanded = expandSearchTerms(searchQuery);
        const matchesName = product.name.toLowerCase().includes(q);
        const matchesTelugu = !!(product.name_telugu && product.name_telugu.includes(searchQuery.trim()));
        const matchesExpanded = expanded.some(term =>
            product.name.toLowerCase().includes(term.toLowerCase()) ||
            (product.name_telugu && product.name_telugu.includes(term))
        );
        const matchesDesc = (product.description || "").toLowerCase().includes(q);
        return matchesName || matchesTelugu || matchesExpanded || matchesDesc;
    });

    // Resilience sort: on high-heat weather, sun-dried staples surface first
    // (they store better when fresh supply is stressed) — no nutrition claims.
    const sortedProducts = [...filteredProducts].sort((a, b) => {
        const aIsDried = a.name.toLowerCase().includes('dried');
        const bIsDried = b.name.toLowerCase().includes('dried');
        if (isHighHeatEvent) {
            if (aIsDried && !bIsDried) return -1;
            if (!aIsDried && bIsDried) return 1;
        }
        return 0;
    });

    return (
        <div className="flex flex-col gap-0 w-full" data-testid="product-grid">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full space-y-10 mt-10">

                <div className="flex flex-col items-center gap-8">
                    <div className="w-full max-w-xl relative group">
                        <Search className="absolute left-5 top-1/2 -translate-y-1/2 text-neutral-600 group-focus-within:text-emerald-500 transition-colors" size={20} />
                        <input
                            type="text"
                            placeholder="Search vegetables, fruits, spices..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full bg-white/[0.03] border border-white/10 text-white rounded-3xl py-4.5 pl-14 pr-6 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all text-base placeholder:text-neutral-600 font-medium"
                        />
                    </div>

                    <div className="w-full flex flex-col md:flex-row items-center gap-4 justify-between">
                        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide py-1">
                            {PRODUCT_CATEGORIES.map((cat: { name: string; emoji: string }) => (
                                <button
                                    key={cat.name}
                                    onClick={() => {
                                        setSelectedCategory(cat.name);
                                    }}
                                    className={`px-5 py-2.5 rounded-2xl text-[10px] font-black whitespace-nowrap tracking-widest uppercase transition-all duration-300 border ${selectedCategory === cat.name
                                        ? 'bg-emerald-500 border-emerald-500 text-black shadow-lg shadow-emerald-500/20'
                                        : 'bg-white/[0.03] text-neutral-500 border-white/5 hover:border-white/20'
                                        }`}
                                >
                                    {cat.emoji} {cat.name}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Weather resilience notice — honest copy, no health claims */}
                {isHighHeatEvent && (
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-3xl p-6 sm:p-8 relative overflow-hidden animate-in fade-in slide-in-from-top-4">
                        <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/10 blur-[100px] rounded-full -mr-32 -mt-32" />
                        <div className="relative z-10 flex flex-col md:flex-row items-center gap-6">
                            <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center">
                                <Sun size={32} className="text-amber-400" />
                            </div>
                            <div className="text-center md:text-left">
                                <h3 className="text-white font-black text-xl tracking-tight uppercase">Hot Weather Advisory</h3>
                                <p className="text-neutral-400 text-sm mt-1 max-w-lg">
                                    Severe heat is stressing fresh supply in our region. Sun-dried staples (which store well in this weather) are listed first today to support the farms hit hardest.
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* Product Grid */}
                {fetchError ? (
                    <div className="text-neutral-500 py-20 text-center w-full">
                        <Search size={48} className="mx-auto text-neutral-800 mb-4" />
                        <p className="text-lg font-light">Could not load products right now.</p>
                        <button
                            onClick={() => { setFetchError(false); setPage(0); }}
                            className="mt-4 text-emerald-500 font-bold hover:underline"
                        >
                            Try Again
                        </button>
                    </div>
                ) : sortedProducts.length === 0 ? (
                    <div className="text-neutral-500 py-20 text-center w-full">
                        <Search size={48} className="mx-auto text-neutral-800 mb-4" />
                        {selectedCategory !== 'All' ? (
                            <>
                                <p className="text-lg font-light">Nothing in {selectedCategory} right now.</p>
                                <p className="text-sm text-neutral-600 mt-2">Our farmers list new crops as they harvest — check the other categories or come back soon.</p>
                            </>
                        ) : searchQuery ? (
                            <>
                                <p className="text-lg font-light">No products match &quot;{searchQuery}&quot;.</p>
                                <p className="text-sm text-neutral-600 mt-2">Try searching by English or Telugu name (e.g. Tomato or టమాటా).</p>
                            </>
                        ) : (
                            <p className="text-lg font-light">The market is getting ready.</p>
                        )}
                        {(selectedCategory !== 'All' || searchQuery) && (
                            <button
                                onClick={() => { setSelectedCategory("All"); setSearchQuery(""); }}
                                className="mt-4 text-emerald-500 font-bold hover:underline"
                            >
                                Show Everything
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="flex flex-col items-center w-full pb-20">
                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-6 w-full">
                            {sortedProducts.map((product, index) => (
                                <CompactProductCard key={product.id} product={product} priority={index < 4} />
                            ))}
                        </div>
                        {hasMore && (
                            <button
                                onClick={() => setPage(p => p + 1)}
                                className="mt-12 px-8 py-3 bg-neutral-900 border border-neutral-800 text-neutral-300 rounded-full font-medium hover:bg-neutral-800 transition-colors"
                            >
                                Load More Products
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
