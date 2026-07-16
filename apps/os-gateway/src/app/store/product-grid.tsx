"use client"

import { useState, useEffect } from "react";
import { Search, Leaf, Sparkles, BrainCircuit, Sun } from "lucide-react";
import Link from "next/link";
import { AddToCartButton } from "./add-to-cart-button";
import { WishlistButton } from "./wishlist-button";

interface Product {
    id: string;
    name: string;
    description: string;
    price_per_unit: number;
    unit_type: string;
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

import { PRODUCT_CATEGORIES } from "../../lib/nutrition-db";
import { DiscoveryFeed } from "./discovery-feed";
import { PDDProductCard, MarketplaceTier } from "./pdd-product-card";
import { getRecommendedProducts } from "../../lib/nutrition-logic";
import { SpectralAnalyzer } from "../../lib/spectral/spectral-analyzer";

export function ProductGrid({ initialProducts, isHighHeatEvent }: { initialProducts: Product[], isHighHeatEvent: boolean }) {
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("All");
    const [isAutoCurated, setIsAutoCurated] = useState(false);


    const [isOptedIn, setIsOptedIn] = useState(false);

    useEffect(() => {
        setIsOptedIn(Object.keys(localStorage).some(k => k.startsWith('jayeone_health_optin_') && localStorage.getItem(k) === 'true'));
    }, []);

    const familyNutrients = isOptedIn ? ["Iron Powerhouse", "Blood Sugar Balance"] : [];
    const recommendedItems = getRecommendedProducts(familyNutrients);

    const filteredProducts = initialProducts.filter(product => {
        const matchesSearch = product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (product.description || "").toLowerCase().includes(searchQuery.toLowerCase());

        const productCategory = product.category || "Vegetables";
        const matchesCategory = selectedCategory === "All" || productCategory === selectedCategory;

        const isRecommended = recommendedItems.some(item => product.name.toLowerCase().includes(item.toLowerCase()));
        const matchesAutoCurate = !isAutoCurated || (isOptedIn && isRecommended);

        return matchesSearch && matchesCategory && matchesAutoCurate;
    });

    // TRIPLE-TIER & RESILIENCE SORTING
    const sortedProducts = [...filteredProducts].sort((a, b) => {
        const aIsDried = a.name.toLowerCase().includes('dried');
        const bIsDried = b.name.toLowerCase().includes('dried');

        // 1. Resilience Boost: If weather stress, promote dried goods
        if (isHighHeatEvent) {
            if (aIsDried && !bIsDried) return -1;
            if (!aIsDried && bIsDried) return 1;
        }

        const aRec = recommendedItems.some(item => a.name.toLowerCase().includes(item.toLowerCase()));
        const bRec = recommendedItems.some(item => b.name.toLowerCase().includes(item.toLowerCase()));

        if (aRec && !bRec) return -1;
        if (!aRec && bRec) return 1;

        return 0;
    });

    return (
        <div className="flex flex-col gap-0 w-full">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full space-y-10 mt-10">
                <DiscoveryFeed />

                <div className="flex flex-col items-center gap-8">
                    <div className="w-full max-w-xl relative group">
                        <Search className="absolute left-5 top-1/2 -translate-y-1/2 text-neutral-600 group-focus-within:text-emerald-500 transition-colors" size={20} />
                        <input
                            type="text"
                            placeholder="Search verified nutrient batches..."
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
                                        setIsAutoCurated(false);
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

                        <button
                            onClick={() => {
                                setIsAutoCurated(!isAutoCurated);
                                setSelectedCategory("All");
                            }}
                            className={`flex items-center gap-3 px-6 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all duration-300 group shadow-xl ${isAutoCurated
                                ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 text-black scale-105'
                                : 'bg-white/5 text-emerald-400 hover:bg-emerald-500/10 border border-emerald-500/30'
                                }`}
                        >
                            <BrainCircuit size={16} className={isAutoCurated ? 'animate-pulse' : ''} />
                            {isAutoCurated ? 'Nutrient Optimization On' : 'Activate Nutrient Command'}
                            <Sparkles size={14} className="group-hover:rotate-12 transition-transform" />
                        </button>
                    </div>
                </div>

                {/* ☀️ RESILIENCE ALERT: Protective Pivot Active */}
                {isHighHeatEvent && (
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-3xl p-6 sm:p-8 relative overflow-hidden animate-in fade-in slide-in-from-top-4">
                        <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/10 blur-[100px] rounded-full -mr-32 -mt-32" />
                        <div className="relative z-10 flex flex-col md:flex-row items-center gap-6">
                            <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center">
                                <Sun size={32} className="text-amber-400" />
                            </div>
                            <div className="text-center md:text-left">
                                <h3 className="text-white font-black text-xl tracking-tight uppercase">Resilience Mode: ACTIVE</h3>
                                <p className="text-neutral-400 text-sm mt-1 max-w-lg">
                                    Severe heat detected in Narpala sectors. AI is prioritizing **Sun-Dried Powerhouses** to protect farmer livelihoods. These batches offer <b>5x concentrated nutrition</b> by weight.
                                </p>
                            </div>
                            <div className="flex-1" />
                            <div className="px-6 py-3 bg-white/10 rounded-2xl border border-white/10">
                                <span className="text-amber-500 font-black text-2xl">5.0x</span>
                                <span className="text-[10px] font-bold text-neutral-500 block uppercase tracking-widest">Density Multiplier</span>
                            </div>
                        </div>
                    </div>
                )}

                {/* Product Grid */}
                {sortedProducts.length === 0 ? (
                    <div className="text-neutral-500 py-20 text-center w-full">
                        <BrainCircuit size={48} className="mx-auto text-neutral-800 mb-4" />
                        <p className="text-lg font-light">No optimized nutrient batches found.</p>
                        <button onClick={() => setIsAutoCurated(false)} className="mt-4 text-emerald-500 font-bold hover:underline">
                            Reset Filters
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 w-full pb-20">
                        {sortedProducts.map((product) => {
                            const isDried = product.name.toLowerCase().includes('dried');
                            const tier: MarketplaceTier = isDried ? 'RESILIENT' : (product.price_per_unit > 80 ? 'SUPREME_PULSE' : 'HERITAGE_DAILY');

                            // Mock Spectral Data per tier
                            const spectralDelta = tier === 'SUPREME_PULSE' ? 12 : (tier === 'RESILIENT' ? 450 : 3);

                            return (
                                <PDDProductCard
                                    key={product.id}
                                    product={{
                                        ...product,
                                        price: product.price_per_unit,
                                        teamPrice: Math.round(product.price_per_unit * 0.8),
                                        image: product.image || `https://images.unsplash.com/photo-1592150621344-828ec1890205?auto=format&fit=crop&w=400&q=80`,
                                        teamCount: 0,
                                        vouchCount: 0,
                                        neededMore: 0,
                                        farmerName: product.farmers?.name || "Verified Farmer",
                                        farmerId: product.farmers?.id || "unknown",
                                        nutrientBenefits: product.health_benefits || [],
                                        familyNeeds: familyNutrients,
                                        tier: tier,
                                        nutrientDensityDelta: spectralDelta,
                                        isDehydrated: isDried,
                                        purityScore: product.purity_score,
                                        marketGrade: product.market_grade,
                                        lastScanAt: product.last_scan_at,
                                        arbiterStatus: product.arbiter_status,
                                        expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
                                        lastScanTimestamp: product.last_scan_at ? new Date(product.last_scan_at).getTime() : (Date.now() - 3600000 * 2), // fallback to 2 hours ago
                                        availableQuantity: product.available_quantity,
                                        isPriceSurged: product.is_price_surged,
                                        surgeReason: product.surge_reason,
                                        acousticNote: product.acoustic_note ?? undefined,
                                        lastDecisionId: product.last_decision_id ?? undefined
                                    }}
                                />
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
