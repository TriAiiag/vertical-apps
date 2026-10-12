import { getSupabaseServerAdmin } from "@/lib/supabase";
import Link from "next/link";
import { ArrowLeft, Truck, Shield, Leaf, Share2, MapPin } from "lucide-react";
import { ProductDetailClient } from "./product-detail-client";
import { getNutrition, dailyPercent } from "../../../lib/nutrition-db";

// ISR: Product detail pages are public and change infrequently.
// Revalidate every 60 seconds — matches the public products list API TTL.
// This prevents cold-start server load and high TTFB under traffic.
export const revalidate = 60;

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;

    const supabase = getSupabaseServerAdmin();

    const { data: product, error } = await supabase
        .from("products")
        .select("*, farmers(name)")
        .eq("id", id)
        .single();

    if (error || !product) {
        return (
            <div className="min-h-screen bg-neutral-950 flex items-center justify-center text-neutral-400">
                <div className="text-center">
                    <p className="text-6xl mb-4">🥬</p>
                    <h1 className="text-2xl font-bold text-white mb-2">Product Not Found</h1>
                    <p className="mb-6">This crop may have been harvested already.</p>
                    <Link href="/store" className="px-6 py-3 rounded-full bg-emerald-500 text-black font-bold hover:bg-emerald-400 transition-all">
                        Back to Store
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-white pb-32 relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-900/15 via-neutral-950 to-neutral-950 pointer-events-none" />

            {/* Header */}
            <div className="sticky top-0 w-full bg-neutral-950/60 border-b border-white/10 backdrop-blur-2xl py-4 px-6 sm:px-8 flex justify-between items-center z-50">
                <Link href="/store" className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group">
                    <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="text-xs font-semibold tracking-widest uppercase">Back</span>
                </Link>
                <span className="text-sm font-light text-neutral-400 tracking-wide">{product.name}</span>
                <div />
            </div>

            <main className="z-10 max-w-5xl mx-auto mt-6 px-4 sm:px-6 relative">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Left: Video/Image */}
                    <div className="relative">
                        <div className="relative w-full aspect-square bg-neutral-900 rounded-3xl overflow-hidden shadow-2xl border border-white/[0.05]">
                            {/* Truth Pass: render the farmer's video only when it
                                exists; otherwise an honest placeholder — no more
                                empty <video> boxes or stock stand-ins. */}
                            {product.video_url ? (
                                <video
                                    src={product.video_url}
                                    autoPlay
                                    loop
                                    muted
                                    playsInline
                                    className={`w-full h-full object-cover ${product.stock_available && Number(product.available_quantity ?? 0) > 0 ? '' : 'opacity-40 grayscale'}`}
                                />
                            ) : (
                                <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-emerald-900/20 via-neutral-900 to-neutral-900">
                                    <span className="text-6xl">🌿</span>
                                    <p className="text-neutral-500 text-xs font-medium">Farmer photo/video coming soon</p>
                                </div>
                            )}

                            {!(product.stock_available && Number(product.available_quantity ?? 0) > 0) && (
                                <div className="absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-sm">
                                    <span className="text-2xl font-bold text-red-400 tracking-widest uppercase bg-black/60 px-6 py-3 rounded-full border border-red-500/30">
                                        Sold Out
                                    </span>
                                </div>
                            )}

                            <div className="absolute top-4 left-4 flex items-center gap-2 bg-black/40 backdrop-blur-md border border-white/10 text-white px-4 py-1.5 rounded-full text-xs font-bold tracking-wider">
                                <div className={`w-1.5 h-1.5 rounded-full ${product.stock_available && Number(product.available_quantity ?? 0) > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-neutral-500'}`} />
                                {product.stock_available && Number(product.available_quantity ?? 0) > 0 ? 'IN SEASON' : 'NEXT HARVEST'}
                            </div>
                        </div>

                        {/* Trust Badges Row */}
                        <div className="flex flex-wrap gap-3 mt-4">
                            <div className="flex-1 min-w-[120px] bg-white/[0.03] border border-white/[0.05] rounded-2xl p-3 flex items-center gap-2">
                                <Leaf size={16} className="text-emerald-400" />
                                <span className="text-[10px] text-neutral-400 font-medium">Natural Farming</span>
                            </div>
                            {product.arbiter_status === 'VERIFIED' ? (
                                <div className="flex-1 min-w-[140px] bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-3 flex items-center gap-2">
                                    <Shield size={16} className="text-emerald-400" />
                                    <div>
                                        <span className="text-[10px] text-emerald-400 font-bold block leading-tight">AI-scanned Safe</span>
                                        <span className="text-[8px] text-emerald-400/60 uppercase tracking-tighter">Grade {product.market_grade || 'A'}</span>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex-1 min-w-[120px] bg-white/[0.03] border border-white/[0.05] rounded-2xl p-3 flex items-center gap-2">
                                    <Shield size={16} className="text-blue-400" />
                                    <span className="text-[10px] text-neutral-400 font-medium">AI Analysis Active</span>
                                </div>
                            )}
                            <div className="flex-1 min-w-[120px] bg-white/[0.03] border border-white/[0.05] rounded-2xl p-3 flex items-center gap-2">
                                <Truck size={16} className="text-amber-400" />
                                <span className="text-[10px] text-neutral-400 font-medium">Harvest-to-Door</span>
                            </div>
                        </div>
                    </div>

                    {/* Right: Product Info + Actions */}
                    <div className="flex flex-col gap-6">
                        {/* Category + Name */}
                        <div>
                            <span className="text-xs text-emerald-400 font-bold tracking-widest uppercase">{product.category || 'Vegetables'}</span>
                            <h1 className="text-4xl font-bold text-white tracking-tight mt-1">{product.name}</h1>
                            <p className="text-xs text-neutral-500 font-bold uppercase tracking-widest mt-2 flex items-center gap-2">
                                Harvested by <span className="text-emerald-500">{product.farmers?.name || 'Verified Farmer'}</span>
                                {product.last_scan_at && (
                                    <>
                                        <span className="w-1 h-1 bg-neutral-700 rounded-full" />
                                        <span>Verified {new Date(product.last_scan_at).toLocaleDateString()}</span>
                                    </>
                                )}
                            </p>
                        </div>

                        {/* Price Block — Phase 0a: price_per_unit is integer paise.
                            Truth Pass: the ×1.4 strikethrough anchor and the
                            always-exactly-29% OFF chip are removed — no
                            products.original_price column exists, so both were
                            fabricated on every PDP. */}
                        <div className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5">
                            <div className="flex items-end gap-3">
                                <span className="text-4xl font-bold text-white">₹{(product.price_per_unit / 100).toFixed(2)}</span>
                            </div>
                            <p className="text-xs text-neutral-500 mt-2">per {product.unit} · Farm Direct Price · No Middlemen</p>
                        </div>

                        {/* Stock Info — Truth Pass: stock_available is BOOLEAN;
                            available_quantity (NUMERIC) is the real quantity. */}
                        <div className="flex items-center gap-3">
                            {product.stock_available && Number(product.available_quantity ?? 0) > 0 ? (
                                <>
                                    <span className="relative flex h-3 w-3">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                        <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                                    </span>
                                    <span className="text-sm text-emerald-400 font-medium">
                                        {Number(product.available_quantity) > 0
                                            ? `${product.available_quantity} ${product.unit} available`
                                            : 'Available — farmer confirms quantity at order'}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <span className="w-3 h-3 rounded-full bg-neutral-600"></span>
                                    <span className="text-sm text-neutral-500 font-medium">Currently unavailable — check back soon</span>
                                </>
                            )}
                        </div>

                        {/* Description */}
                        <div>
                            <h3 className="text-sm font-bold text-neutral-300 uppercase tracking-widest mb-3">About This Crop</h3>
                            <p className="text-neutral-400 leading-relaxed">{product.description}</p>
                        </div>

                        {/* Nutrition Panel */}
                        {(() => {
                            const nutrition = getNutrition(product.name);
                            if (!nutrition) return (
                                <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-2xl p-5">
                                    <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-widest mb-3">🧬 Nutrition</h3>
                                    <p className="text-neutral-400 text-sm leading-relaxed">
                                        Grown with natural farming methods. We don&apos;t have a verified nutrition entry for this item yet — ask the farmer in your order notes if it matters to you.
                                    </p>
                                </div>
                            );
                            const bars = [
                                { label: "Calories", value: nutrition.calories, unit: "kcal", pct: dailyPercent(nutrition.calories, 'calories'), color: "bg-amber-500" },
                                { label: "Protein", value: nutrition.protein, unit: "g", pct: dailyPercent(nutrition.protein, 'protein'), color: "bg-blue-500" },
                                { label: "Fiber", value: nutrition.fiber, unit: "g", pct: dailyPercent(nutrition.fiber, 'fiber'), color: "bg-green-500" },
                                { label: "Vitamin C", value: nutrition.vitaminC, unit: "mg", pct: dailyPercent(nutrition.vitaminC, 'vitaminC'), color: "bg-orange-500" },
                                { label: "Iron", value: nutrition.iron, unit: "mg", pct: dailyPercent(nutrition.iron, 'iron'), color: "bg-red-500" },
                                { label: "Calcium", value: nutrition.calcium, unit: "mg", pct: dailyPercent(nutrition.calcium, 'calcium'), color: "bg-purple-500" },
                            ];
                            return (
                                <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-2xl p-5">
                                    <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-widest mb-4">🧬 Nutrition (per 100g · Source: IFCT 2024)</h3>
                                    <div className="space-y-2.5">
                                        {bars.map(b => (
                                            <div key={b.label} className="flex items-center gap-3">
                                                <span className="text-[11px] text-neutral-400 w-16 shrink-0">{b.label}</span>
                                                <div className="flex-1 bg-white/[0.05] rounded-full h-2 overflow-hidden">
                                                    <div className={`h-full rounded-full ${b.color} transition-all`} style={{ width: `${Math.min(b.pct, 100)}%` }} />
                                                </div>
                                                <span className="text-[10px] text-neutral-500 w-16 text-right">{b.value}{b.unit} ({b.pct}%)</span>
                                            </div>
                                        ))}
                                    </div>
                                    {nutrition.healthBenefits.length > 0 && (
                                        <div className="mt-4 pt-3 border-t border-emerald-500/10">
                                            <div className="flex flex-wrap gap-2">
                                                {nutrition.healthBenefits.map((b, i) => (
                                                    <span key={i} className="px-2 py-1 rounded-full bg-emerald-500/10 text-emerald-400 text-[10px] font-medium">
                                                        ✅ {b}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                    <p className="text-emerald-400/60 text-[10px] mt-3 italic">{nutrition.dailyValueNote}</p>
                                </div>
                            );
                        })()}
                        
                        {/* Phase 7: Trust Story (Verification Evidence) */}
                        {product.verification_images && product.verification_images.length > 0 && (
                            <div className="bg-white/[0.03] border border-white/[0.05] rounded-3xl p-6 space-y-4">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-sm font-bold text-amber-400 uppercase tracking-widest flex items-center gap-2">
                                        <Shield className="text-amber-500" size={16} />
                                        Trust Story: Proof of Origin
                                    </h3>
                                    <div className="px-2 py-1 bg-amber-500/10 rounded-md text-[8px] font-black text-amber-500 uppercase tracking-widest border border-amber-500/20">
                                        Verified Mandate
                                    </div>
                                </div>
                                
                                <p className="text-neutral-400 text-xs leading-relaxed">
                                    When a farmer completes a live verification, the captured frames appear here for this specific crop.
                                </p>

                                <div className="grid grid-cols-4 gap-3">
                                    {product.verification_images.slice(0, 4).map((img: string, i: number) => (
                                        <div key={i} className="aspect-[3/4] bg-neutral-900 rounded-xl overflow-hidden border border-white/5 group relative">
                                            <img 
                                                src={img} 
                                                alt={`Verification Frame ${i+1}`} 
                                                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                                            />
                                            <div className="absolute top-1 right-1 bg-black/60 backdrop-blur-sm rounded-md px-1.5 py-0.5 text-[6px] font-black text-white/40 uppercase">
                                                Frame {i+1}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <div className="pt-4 border-t border-white/5 flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-500">
                                            <MapPin size={12} />
                                        </div>
                                        <div>
                                            <span className="text-[8px] text-neutral-500 font-black uppercase tracking-widest block">Geospatial Stamp</span>
                                            <span className="text-[10px] text-white font-mono">
                                                {/* Truth Pass: no more hardcoded Hyderabad fallback —
                                                    render coordinates only when the product actually has them. */}
                                                {product.lat != null && product.lng != null
                                                    ? `${product.lat.toFixed(4)}° N, ${product.lng.toFixed(4)}° E`
                                                    : 'Approximate area only'}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <span className="text-[8px] text-neutral-500 font-black uppercase tracking-widest block">Scan Recency</span>
                                        <span className="text-[10px] text-white font-mono">
                                            {product.last_scan_at ? new Date(product.last_scan_at).toLocaleTimeString() : 'Not scanned yet'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Legal Compliance AI Disclaimer */}
                        <div className="bg-white/[0.02] border border-white/[0.05] rounded-3xl p-6 mt-4 text-xs text-neutral-500">
                            <h3 className="font-bold text-neutral-400 mb-2">AI Disclaimer: This product was AI-scanned.</h3>
                            <ol className="list-decimal list-inside space-y-1">
                                <li>The AI assesses based on provided media.</li>
                                <li>Real-world conditions may vary.</li>
                                <li>This is not a guarantee of absolute purity.</li>
                                <li>Consumers should exercise their own judgment.</li>
                                <li>JayeoneOS is a technology platform, not a certifier.</li>
                            </ol>
                        </div>

                        {/* Add to Cart + Share */}
                        <ProductDetailClient
                            productId={product.id}
                            productName={product.name}
                            price={product.price_per_unit}
                            unit={product.unit}
                            stockAvailable={product.stock_available}
                            description={product.description}
                            category={product.category}
                        />
                    </div>
                </div>
            </main>
        </div>
    );
}
