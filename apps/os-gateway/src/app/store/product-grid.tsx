"use client";

import { useState, useEffect, useRef } from "react";
import { Search, Sun } from "lucide-react";
import { PRODUCT_CATEGORIES } from "../../lib/nutrition-db";
import { CompactProductCard } from "./compact-product-card";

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
    created_at?: string;   // W1 keyset anchor (r164-D1/F-C1)
}

/**
 * Keyset cursor for browse-mode pagination (W1 r164-D1, closing F-C1).
 * Anchored on the last row of the current page per the server's
 * (created_at DESC, id DESC) contract — the API emits `nextCursor`
 * only in browse mode; search mode is strictly offset-paginated.
 */
interface KeysetCursor {
    created_at: string;
    id: string;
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
    const [hasMore, setHasMore] = useState(false);
    const [fetchError, setFetchError] = useState(false);
    const [paginationError, setPaginationError] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const abortRef = useRef<AbortController | null>(null);
    // W1 r164-D1 (F-C1): browse-mode keyset cursor + search-mode page ref.
    // `cursor` is state (drives Load More); `searchPageRef` is a ref so
    // incrementing it during Load More never re-triggers the page-0 effect.
    const [cursor, setCursor] = useState<KeysetCursor | null>(null);
    const searchPageRef = useRef(0);
    // Seat C r165 review (MAJOR-2): monotonic filter epoch — loadMore captures
    // the epoch at click time and discards its own response if the user
    // changed filters while the request was in flight (prevents stale rows
    // being appended into a new view and the page/cursor refs being clobbered).
    const filterEpochRef = useRef(0);
    // Retry epoch: bumping forces the page-0 effect to refetch even when
    // search/category are unchanged (React bails out on same-value setState).
    const [retryEpoch, setRetryEpoch] = useState(0);

    // Mirrors the server's mode split exactly: a non-empty trimmed query
    // (server: tokens > 0) → Search Mode (offset pagination); anything else
    // (incl. category-only) → Browse Mode (keyset pagination).
    const trimmedQuery = searchQuery.trim();
    const isSearchMode = trimmedQuery.length > 0;
    const isDefaultView = !isSearchMode && selectedCategory === 'All';

    /**
     * F-C1 id-dedupe: append only products whose id we don't already hold.
     * SSR overlap, the RPC-fallback path (which ignores cursors), and
     * out-of-order responses can all re-deliver rows — duplicates are
     * absorbed here instead of rendered twice.
     */
    const appendDeduped = (prev: Product[], incoming: Product[]): Product[] => {
        const seen = new Set(prev.map(p => p.id));
        return [...prev, ...incoming.filter(p => !seen.has(p.id))];
    };

    // Reset pagination state when search or category changes
    useEffect(() => {
        setCursor(null);
        searchPageRef.current = 0;
        filterEpochRef.current += 1;   // invalidate in-flight loadMore responses
        setPaginationError(false);
    }, [searchQuery, selectedCategory]);

    // Page-0 fetch: default view uses SSR data; any query/category change
    // fetches page 0 from the API. Subsequent pages are driven by loadMore().
    useEffect(() => {
        // If everything is default, use the SSR-rendered initialProducts
        if (isDefaultView) {
            setServerProducts(initialProducts);
            setHasMore(initialProducts.length >= 16);
            // Derive the browse cursor from the last SSR row — the keyset
            // contract anchors on whatever the current page's last row is.
            const last = initialProducts[initialProducts.length - 1];
            setCursor(last?.created_at && last?.id ? { created_at: last.created_at, id: last.id } : null);
            setFetchError(false);
            return;
        }

        // Cancel previous in-flight request
        if (abortRef.current) abortRef.current.abort();
        abortRef.current = new AbortController();
        filterEpochRef.current += 1;   // also invalidate any in-flight loadMore

        const params = new URLSearchParams();
        if (trimmedQuery) params.set('q', trimmedQuery);
        if (selectedCategory !== 'All') params.set('category', selectedCategory);
        // Page-0 semantics for both modes: no cursor, no page param.

        // Seat C r165 review (MINOR-4): 300ms debounce — keystroke-level
        // fetching burned rate-limit tokens server-side and would log every
        // partial query into search_analytics (Stage-3 history pollution).
        const timer = setTimeout(() => {
            fetch(`/api/public/products?${params}`, { signal: abortRef.current!.signal })
                .then(r => {
                    // Seat C r165 review (MAJOR-1): a 429/5xx previously
                    // resolved to `{success:false}` with no `products` key and
                    // silently no-opped — the "category switch looks dead"
                    // failure mode the Truth Pass comment below promises is fixed.
                    if (!r.ok) throw new Error(`HTTP ${r.status}`);
                    return r.json();
                })
                .then(data => {
                    if (data.products) {
                        setServerProducts(data.products);
                        setHasMore(isSearchMode ? !!data.hasMore : (!!data.nextCursor && !!data.hasMore));
                        // Browse mode requires BOTH nextCursor and hasMore to
                        // continue (F-A3 contradictory-termination guard).
                        setCursor(!isSearchMode && data.nextCursor ? {
                            created_at: data.nextCursor.cursor_created_at,
                            id: data.nextCursor.cursor_id,
                        } : null);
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
        }, 300);

        return () => { clearTimeout(timer); abortRef.current?.abort(); };
    }, [searchQuery, selectedCategory, initialProducts, retryEpoch]);

    /**
     * W1 r164-D1: Load More — browse mode advances the keyset cursor
     * (?cursor_created_at=&cursor_id=, URLSearchParams-encoded); search
     * mode advances the offset page. Id-dedupe on append, and a
     * zero-new-rows response in cursor mode stops the button (the
     * fallback path ignoring cursors would otherwise loop the same page).
     */
    const loadMore = async () => {
        if (loadingMore) return;
        setLoadingMore(true);
        const epochAtClick = filterEpochRef.current;
        try {
            const params = new URLSearchParams();
            if (trimmedQuery) params.set('q', trimmedQuery);
            if (selectedCategory !== 'All') params.set('category', selectedCategory);
            if (isSearchMode) {
                params.set('page', String(searchPageRef.current + 1));
            } else if (cursor) {
                params.set('cursor_created_at', cursor.created_at);
                params.set('cursor_id', cursor.id);
            } else {
                // No anchor and not search mode: nothing further to fetch.
                setHasMore(false);
                return;
            }

            const res = await fetch(`/api/public/products?${params.toString()}`);
            // Seat C r165 review (MAJOR-1): surface HTTP errors (429/5xx),
            // don't silently keep the old grid.
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (filterEpochRef.current !== epochAtClick) {
                // Seat C r165 review (MAJOR-2): filters changed while this
                // request was in flight — the response belongs to a view the
                // user has left. Discard it entirely (no append, no ref updates).
                return;
            }
            if (!data.products) {
                if (serverProducts.length === 0) {
                    setFetchError(true);
                } else {
                    setPaginationError(true);
                }
                return;
            }

            const incoming = data.products as Product[];
            if (isSearchMode) {
                searchPageRef.current += 1;
                setServerProducts(prev => appendDeduped(prev, incoming));
                setHasMore(!!data.hasMore);
            } else {
                const fresh = (() => {
                    const seen = new Set(serverProducts.map(p => p.id));
                    return incoming.filter(p => !seen.has(p.id));
                })();
                if (fresh.length === 0) {
                    // Browse-cursor guard: the server regurgitated rows we
                    // already hold (fallback path ignores cursors — F-C4).
                    // Stop instead of offering a Load More that loops forever.
                    setHasMore(false);
                    return;
                }
                setServerProducts(prev => appendDeduped(prev, incoming));
                setCursor(data.nextCursor ? {
                    created_at: data.nextCursor.cursor_created_at,
                    id: data.nextCursor.cursor_id,
                } : null);
                setHasMore(!!data.nextCursor && !!data.hasMore);
            }
            setFetchError(false);
            setPaginationError(false);
        } catch (err) {
            console.error('[ProductGrid] loadMore failed:', err);
            if (serverProducts.length === 0) {
                setFetchError(true);
            } else {
                setPaginationError(true);
            }
        } finally {
            setLoadingMore(false);
        }
    };

    // W1 r180 (r179 Seat A, Option B): the server (search_products_v2 over
    // search_vector = name‖name_telugu‖description‖category) is authoritative.
    // The pre-W1 client substring re-filter wiped category/description server
    // matches (the route returns no description; category was never checked
    // client-side) — live-proven 100% wipe for "vegetables"/"spices". Browse
    // mode was always a no-op here (early `return true`). The only behavior
    // delta: during the 300ms debounce the stale SSR rows render unfiltered.
    const filteredProducts = serverProducts;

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

                {/* Stale content warning banner when refresh/filter fails but cached products exist */}
                {fetchError && serverProducts.length > 0 && (
                    <div className="mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left w-full">
                        <div>
                            <p className="text-sm font-medium text-amber-300">కొత్త ఉత్పత్తులు లోడ్ కాలేదు — పాత జాబితా చూపిస్తున్నాము</p>
                            <p className="text-xs text-neutral-400 mt-0.5">Could not refresh catalog. Displaying previously loaded products.</p>
                        </div>
                        <button
                            onClick={() => { setFetchError(false); setPaginationError(false); setCursor(null); searchPageRef.current = 0; setRetryEpoch(e => e + 1); }}
                            className="px-4 py-1.5 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-300 text-xs font-semibold hover:bg-amber-500/30 transition-colors whitespace-nowrap"
                        >
                            మళ్లీ ప్రయత్నించండి / Retry
                        </button>
                    </div>
                )}

                {/* Product Grid */}
                {fetchError && serverProducts.length === 0 ? (
                    <div className="text-neutral-500 py-20 text-center w-full">
                        <Search size={48} className="mx-auto text-neutral-800 mb-4" />
                        <p className="text-lg font-light">Could not load products right now.</p>
                        <button
                            onClick={() => { setFetchError(false); setCursor(null); searchPageRef.current = 0; setRetryEpoch(e => e + 1); }}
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
                        {paginationError ? (
                            <div className="mt-8 flex flex-col items-center text-center">
                                <p className="text-sm text-neutral-400">Could not load more products right now.</p>
                                <button
                                    onClick={() => { setPaginationError(false); loadMore(); }}
                                    className="mt-3 px-6 py-2 rounded-full border border-emerald-500/50 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/10 transition-colors"
                                >
                                    Retry Loading More
                                </button>
                            </div>
                        ) : hasMore ? (
                            <button
                                onClick={loadMore}
                                disabled={loadingMore}
                                className="mt-12 px-8 py-3 bg-neutral-900 border border-neutral-800 text-neutral-300 rounded-full font-medium hover:bg-neutral-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {loadingMore ? "Loading…" : "Load More Products"}
                            </button>
                        ) : null}
                    </div>
                )}
            </div>
        </div>
    );
}
