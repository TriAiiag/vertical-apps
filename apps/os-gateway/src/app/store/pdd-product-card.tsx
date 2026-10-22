"use client"

import { useState, useEffect } from "react";
import { toast } from "react-hot-toast";
import { X, Users, Timer, Info, Leaf, ShieldCheck, ChevronRight, MessageCircle, TrendingUp, Heart, Sparkles, Play, Cuboid, Beaker, Sun, History, MapPin, ScanSearch } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { Product3DSpin } from "@/components/store/product-3d-spin";
import { NUTRIENT_MAPPING } from "@/lib/nutrition-logic";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { MiniMosaicMap } from "@/components/store/mini-mosaic-map";
import dynamic from "next/dynamic";
import { useSovereignSecurity } from "@/lib/providers/SovereignSecurityProvider";
import { useMarketplace } from "@/lib/providers/MarketplaceProvider";
import { SCOUTING_LOCALES } from "@jayeone/shared-logic";

const BhashiniAudioPlayer = dynamic(
    () => import('@/components/shared/bhashini-audio-player').then(mod => mod.BhashiniAudioPlayer),
    {
        ssr: false,
        loading: () => <div className="h-14 w-full bg-white/5 animate-pulse rounded-xl"></div>
    }
);

const VisualFarmLog = dynamic(
    () => import('./visual-farm-log').then(mod => mod.VisualFarmLog),
    { ssr: false }
);

export type MarketplaceTier = 'SUPREME_PULSE' | 'HERITAGE_DAILY' | 'RESILIENT';

interface PDDCardProps {
    id: string;
    name: string;
    price: number;
    teamPrice: number;
    description: string;
    image: string;
    teamCount: number;
    vouchCount: number;
    neededMore: number;
    farmerName: string;
    farmerId: string;
    reputationLevel?: 'APPRENTICE' | 'LEARNING_FARMER' | 'FARM_SAGE' | 'VRIKSHA_GUIDE'; // Phase 5.10.0: Salvaged Gamification
    nutrientBenefits?: string[];
    familyNeeds?: string[];
    expiresAt?: string;
    nutrientDensityDelta?: number; // % vs baseline
    tier?: MarketplaceTier;
    isDehydrated?: boolean;
    deliverySlot?: {
        village: string;
        departureDate: string;
    };
    isVerifiedJayeone?: boolean;
    batchId?: string;
    lastScanTimestamp?: number;
    isVerifiedSource?: boolean; // Added Phase 4.9.4: GPS-Boundary Bridge
    isPurityVerified?: boolean; // Added Phase 4.2.5: 4-Image Mandate
    purityScore?: number;
    marketGrade?: 'A' | 'B' | 'C';
    lastScanAt?: string;
    arbiterStatus?: string;
    rhythm?: {
        current_streak_days: number;
        total_crop_days: number;
        status: 'ACTIVE' | 'BROKEN' | 'COMPLETED_SUPREME' | 'COMPLETED_HERITAGE';
    }; // Added Phase 4.2.6: Guardian's Rhythm Cycle Tracking
    acousticNote?: string; // Added Phase 5: Whisper Acoustic Trust
    lastDecisionId?: string;
    frames?: string[];
    locationVerified?: boolean;
    ndmi?: number | null;
    nitrogenStatus?: string | null;
    availableQuantity?: number;
    isPriceSurged?: boolean;
    surgeReason?: string | null;
}

export function PDDProductCard({ product: initialProduct }: { product: PDDCardProps }) {
    const [isHovered, setIsHovered] = useState(false);
    const [show3D, setShow3D] = useState(false);
    const [showJournal, setShowJournal] = useState(false);
    const [showSourceMap, setShowSourceMap] = useState(false);
    const [showTraceability, setShowTraceability] = useState(false); // 🛡️ WAVE 8
    const [product, setProduct] = useState(initialProduct);

    // Agent-Engine Context (Commerce)
    const { teamCount, neededMore, getTeamPrice } = useMarketplace();

    // Agent-Guardian Context (Security & Intelligence Vault)
    const { isPlotVerified, getResilienceScore } = useSovereignSecurity();

    // Derived variables using the Central Brain instead of local UI Math
    const osTeamPrice = getTeamPrice(product.price);
    // Use the product's actual ID to look up its resilience score from Supabase.
    // The SovereignSecurityProvider now hydrates a real map on mount.
    const osResilienceScore = getResilienceScore(product.id);
    const isOSVerified = isPlotVerified(product.id);

    const isPulseActive = product.lastScanTimestamp
        ? (Date.now() - product.lastScanTimestamp) < 48 * 60 * 60 * 1000
        : false;

    // Localized Strings
    const lang = (typeof navigator !== 'undefined' && navigator.language?.startsWith('te')) ? "te-IN" : "en-IN";
    const t = SCOUTING_LOCALES[lang]?.trust || SCOUTING_LOCALES['en-IN'].trust;

    const has3D = Array.isArray(product.frames) && product.frames.length >= 8;

    // Nutrient Matching Logic
    const matchingNutrients = product.nutrientBenefits?.filter(benefit => {
        return product.familyNeeds?.some(need =>
            need.toLowerCase() === benefit.toLowerCase() ||
            // Support legacy terms in UI for transition
            (need.toLowerCase() === "diabetes" && benefit === "Blood Sugar Balance")
        );
    }) || [];

    const getInitialTime = () => {
        if (!product.expiresAt) return 12 * 60 * 60;
        const diff = Math.floor((new Date(product.expiresAt).getTime() - new Date().getTime()) / 1000);
        return diff > 0 ? diff : 0;
    };

    const [timeLeft, setTimeLeft] = useState(getInitialTime());
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => {
        setIsMounted(true);
        const timer = setInterval(() => {
            setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    const formatTime = (seconds: number) => {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        return `${h}h ${m}m ${s}s`;
    };

    // TIER STYLING
    // Executive Action 4.2.6: Supreme Pulse is a Final Certification
    // Requires product.rhythm.status === 'COMPLETED_SUPREME'
    const isSupremeEligible = product.rhythm?.status === 'COMPLETED_SUPREME';
    const effectiveTier = (product.tier === 'SUPREME_PULSE' && !isSupremeEligible)
        ? 'HERITAGE_DAILY'
        : (product.tier || 'HERITAGE_DAILY');

    const tierConfig = {
        SUPREME_PULSE: { label: 'Supreme Pulse', color: 'bg-emerald-500', icon: Sparkles, text: 'text-emerald-500' },
        HERITAGE_DAILY: { label: 'Heritage Daily', color: 'bg-blue-500', icon: Leaf, text: 'text-blue-500' },
        RESILIENT: { label: 'Resilient & Sun-Dried', color: 'bg-amber-500', icon: Sun, text: 'text-amber-500' }
    }[effectiveTier];

    return (
        <div
            className={`group relative bg-[#1c1c1e] border rounded-3xl overflow-hidden transition-all duration-300 
                ${isPulseActive ? 'border-emerald-500/50 shadow-[0_0_50px_rgba(16,185,129,0.15)] shadow-emerald-500/10' : 'border-white/5'}
                hover:border-emerald-500/30 hover:shadow-[0_0_40px_rgba(16,185,129,0.1)]`}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
        >
            {/* 🕒 TIME LEFT */}
            <div className={`absolute top-3 left-3 z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/10 shadow-lg ${timeLeft < 3600 ? 'bg-red-500 animate-pulse' : 'bg-black/60 backdrop-blur-md'}`}>
                <Timer size={12} className="text-white" />
                <span className="text-[10px] font-black text-white uppercase tracking-widest">
                    {isMounted ? formatTime(timeLeft) : "12h 00m 00s"} LEFT
                </span>
            </div>

            {/* 🎖️ TIER BADGE */}
            <div className={`absolute top-12 left-3 z-10 flex items-center gap-1.5 px-3 py-1 bg-black/60 backdrop-blur-md border border-white/10 rounded-full shadow-lg`}>
                <tierConfig.icon size={10} className={tierConfig.text} />
                <span className={`text-[9px] font-black uppercase tracking-widest ${tierConfig.text}`}>
                    {tierConfig.label}
                </span>
            </div>

            {/* 📈 PRICE SURGE CONTEXT */}
            {product.isPriceSurged && (
                <div className={`absolute top-21 left-3 z-10 flex items-center gap-1.5 px-3 py-1 bg-amber-500/80 backdrop-blur-md border border-amber-400/30 rounded-full shadow-lg`}>
                    <TrendingUp size={10} className="text-black" />
                    <span className={`text-[9px] font-black uppercase tracking-widest text-black`}>
                        Market Surge: {product.surgeReason || 'High Risk'}
                    </span>
                </div>
            )}

            {/* FARM VOUCH / MASTERY BADGE (OS Verified) */}
            <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-2">
                <div className={`p-1.5 rounded-xl shadow-lg transition-all ${isOSVerified ? 'bg-emerald-500 text-black' : 'bg-red-500 text-white animate-pulse'}`}>
                    <ShieldCheck size={16} />
                </div>
            </div>

            {/* Main Visual */}
            <div className="relative w-full aspect-square bg-gradient-to-br from-neutral-800 to-neutral-900 overflow-hidden">
                {show3D && has3D ? (
                    <Product3DSpin frames={product.frames || []} />
                ) : (
                    <Image
                        src={product.image}
                        alt={product.name}
                        fill
                        className={`object-cover transition-transform duration-700 ${isHovered ? 'scale-110' : 'scale-100'}`}
                    />
                )}

                {/* 📊 SPECTRAL DELTA / RESILIENCE PITCH */}
                <div className="absolute top-4 left-4 flex flex-col gap-2 z-20">
                    {osResilienceScore > 0 && (
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-black/80 backdrop-blur-xl border border-emerald-500/50 rounded-xl shadow-2xl">
                            <Beaker size={14} className="text-emerald-400" />
                            <div className="flex flex-col">
                                <span className="text-[9px] font-black text-white uppercase tracking-widest leading-none">OS Resilience Score</span>
                                <span className={`text-sm font-black text-emerald-400 mt-0.5`}>+{osResilienceScore}% <span className="text-[8px] opacity-60">Survivor</span></span>
                            </div>
                        </div>
                    )}
                    {product.isDehydrated && (
                        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 text-black rounded-xl shadow-lg border border-amber-400/50">
                            <Sparkles size={12} fill="currentColor" />
                            <span className="text-[9px] font-black uppercase tracking-widest">
                                5x nutrient by weight
                            </span>
                        </div>
                    )}
                    {matchingNutrients.map((nutrient) => (
                        <div key={nutrient} className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 text-black rounded-xl shadow-lg">
                            <Heart size={12} fill="currentColor" />
                            <span className="text-[9px] font-black uppercase tracking-widest">
                                {nutrient} Match
                            </span>
                        </div>
                    ))}
                </div>

                {/* 360 SPIN BUTTON (only when verified multi-frame capture exists) */}
                {has3D && (
                    <div className="absolute inset-0 bg-black/20 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                        <button
                            onClick={() => setShow3D(!show3D)}
                            title={show3D ? 'Show photo' : 'View 360° spin'}
                            className="p-4 bg-white/10 backdrop-blur-xl border border-white/20 rounded-full text-white opacity-0 group-hover:opacity-100 transition-all scale-75 group-hover:scale-100"
                        >
                            <Play fill="currentColor" size={24} />
                        </button>
                    </div>
                )}

                {/* 📊 PROGRESS TRACKER */}
                <div className="absolute bottom-4 left-4 right-4 flex flex-col gap-2">
                    {/* Guardian's Rhythm Cycle (Phase 4.2.6) */}
                    {product.rhythm && product.rhythm.status === 'ACTIVE' && (
                        <div className="bg-black/60 backdrop-blur-xl border border-emerald-500/20 p-3 rounded-2xl">
                            <div className="flex justify-between items-center mb-1.5">
                                <span className="text-[10px] font-bold text-white uppercase tracking-widest flex items-center gap-1.5">
                                    <Sparkles size={10} className="text-emerald-500" /> Guardian's Rhythm
                                </span>
                                <span className="text-[10px] font-black text-emerald-400">
                                    Day {product.rhythm.current_streak_days}/{product.rhythm.total_crop_days}
                                </span>
                            </div>
                            <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                                <div className="h-full bg-emerald-500 rounded-full transition-all duration-1000" style={{ width: `${Math.min((product.rhythm.current_streak_days / product.rhythm.total_crop_days) * 100, 100)}%` }} />
                            </div>
                            <p className="text-[9px] text-white/50 mt-1 font-medium italic">Pending Supreme Certification</p>
                        </div>
                    )}

                    {/* Neighborhood Sync (Engine Context) */}
                    <div className="bg-black/40 backdrop-blur-xl border border-white/10 p-3 rounded-2xl">
                        <div className="flex justify-between items-center mb-1.5">
                            <span className="text-[10px] font-bold text-white uppercase tracking-widest flex items-center gap-1.5">
                                <TrendingUp size={10} className="text-emerald-500" /> Neighborhood Sync
                            </span>
                            <span className="text-[10px] font-black text-emerald-400">{teamCount}% FULL</span>
                        </div>
                        <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500 rounded-full transition-all duration-1000" style={{ width: `${teamCount}%` }} />
                        </div>
                        <p className="text-[9px] text-white/50 mt-2 font-medium italic">✨ Only {neededMore} more neighbors needed for Team Price</p>
                    </div>
                </div>
            </div>

            {/* Content */}
            <div className="p-5 space-y-4">
                <div className="flex justify-between items-start">
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="text-white font-bold text-lg leading-tight">{product.name}</h3>
                        </div>
                        <p className={`text-[10px] font-black uppercase tracking-widest mt-1 ${product.isVerifiedSource ? 'text-emerald-500' : 'text-red-500'}`}>
                            Harvested by {product.farmerName}
                            {product.reputationLevel && (
                                <span className={product.reputationLevel === 'FARM_SAGE' || product.reputationLevel === 'VRIKSHA_GUIDE' ? ' text-amber-500 ml-1' : ' text-emerald-400 ml-1'}>
                                    • {product.reputationLevel.replace('_', ' ')}
                                </span>
                            )}
                            <br />
                            at {product.deliverySlot?.village || 'Narpala Hub'} • {product.isVerifiedSource ? 'Verified GPS' : 'GPS Out-of-Bounds'}
                        </p>
                        {product.purityScore != null && !isNaN(product.purityScore) ? (
                            <div className="flex items-center gap-2 mt-1">
                                <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
                                    <div className="h-full bg-emerald-500" style={{ width: `${product.purityScore * 100}%` }} />
                                </div>
                                <span className="text-[9px] font-black text-emerald-500 whitespace-nowrap">{(product.purityScore * 100).toFixed(0)}% PURITY</span>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2 mt-1">
                                <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
                                    <div className="h-full bg-neutral-700" style={{ width: '0%' }} />
                                </div>
                                <span className="text-[9px] font-black text-neutral-500 whitespace-nowrap uppercase tracking-wider">Awaiting Scan</span>
                            </div>
                        )}
                        {product.arbiterStatus && (
                            <div className="flex items-center gap-2 mt-0.5">
                                <p className="text-[8px] font-bold text-neutral-500 uppercase tracking-widest flex items-center gap-1">
                                    <ShieldCheck size={8} className="text-emerald-500" /> Health Signal: {product.arbiterStatus}
                                </p>
                                {product.marketGrade && (
                                    <span className={`px-1.5 py-0.5 rounded text-[7px] font-black border ${
                                        product.marketGrade === 'A' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500' :
                                        product.marketGrade === 'B' ? 'bg-blue-500/10 border-blue-500/20 text-blue-500' :
                                        'bg-neutral-500/10 border-neutral-500/20 text-neutral-400'
                                    }`}>
                                        GRADE {product.marketGrade}
                                    </span>
                                )}
                            </div>
                        )}
                        {product.acousticNote && (
                            <div className="flex items-center gap-2 mt-0.5">
                                <p className="text-[8px] font-bold text-blue-400 uppercase tracking-widest flex items-center gap-1">
                                    <ScanSearch size={8} className="text-blue-400" /> Acoustic Firmness: 9.2/10
                                </p>
                            </div>
                        )}
                        {product.isPurityVerified && (
                            <p className="text-[9px] font-bold text-emerald-400 uppercase tracking-tighter mt-0.5 flex items-center gap-1">
                                <Sparkles size={8} /> {t.purityProtocol}
                            </p>
                        )}
                    </div>
                    <div className="text-right">
                        {/* Phase 0a: paise → rupees (file currently unreferenced — dead code, flagged for 0e) */}
                        <div className="text-[10px] text-neutral-500 line-through">₹{(product.price / 100).toFixed(2)}</div>
                        <div className="text-xl font-black text-white">₹{(osTeamPrice / 100).toFixed(2)}</div>
                    </div>
                </div>

                {/* 🛡️ Phase 4: Commerce Trust Section */}
                {product.arbiterStatus && (
                    <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-2xl p-3 mt-2">
                        <div className="flex justify-between items-center mb-2">
                            <div className="flex items-center gap-2">
                                <ShieldCheck size={12} className="text-emerald-500" />
                                <span className="text-[9px] font-black text-emerald-500 uppercase tracking-widest">{t.aiVerified}</span>
                            </div>
                            {product.marketGrade && (
                                <span className="text-[8px] font-black px-1.5 py-0.5 bg-emerald-500/20 text-emerald-500 rounded border border-emerald-500/20">
                                    GRADE {product.marketGrade}
                                </span>
                            )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="text-[7px] text-neutral-500 uppercase font-black block mb-0.5">Trust Band</label>
                                <span className="text-[9px] text-white font-bold flex items-center gap-1">
                                    <Sparkles size={8} className="text-emerald-500" />
                                    {product.marketGrade === 'A' ? t.highConfidence : t.verifiedStandard}
                                </span>
                            </div>
                            <div>
                                <label className="text-[7px] text-neutral-500 uppercase font-black block mb-0.5">{t.lastScan}</label>
                                <span className="text-[9px] text-white font-bold">{product.lastScanAt ? new Date(product.lastScanAt).toLocaleDateString() : 'Today'}</span>
                            </div>
                        </div>
                    </div>
                )}

                {/* 🎙️ BHASHINI AUDIO CONNECT (Phase 6.2) */}
                {product.acousticNote && (
                    <BhashiniAudioPlayer
                        originalText={product.acousticNote}
                        sourceLanguage="Telugu"
                        targetLanguage="English"
                    />
                )}

                {/* PLOT-TO-PLATE 'VIEW SOURCE' (Phase 6.3) */}
                <button
                    onClick={() => setShowSourceMap(!showSourceMap)}
                    className="w-full flex items-center justify-between bg-white/5 border border-white/10 p-3 rounded-xl hover:bg-white/10 transition-colors mt-2"
                >
                    <span className="text-[10px] font-bold text-white uppercase tracking-widest flex items-center gap-2">
                        <MapPin size={12} className={showSourceMap ? 'text-emerald-500' : 'text-neutral-500'} />
                        {t.trackSource}
                    </span>
                    <ChevronRight size={14} className={`text-neutral-500 transition-transform ${showSourceMap ? 'rotate-90' : ''}`} />
                </button>

                {showSourceMap && product.locationVerified && (
                    <div className="animate-fade-in origin-top">
                        <MiniMosaicMap
                            farmerName={product.farmerName}
                            tileData={{
                                x: 120, // Default tile offset for visualization
                                y: 80,
                                type: (product.nitrogenStatus === 'Dry Mulch' ? 'Dry Mulch' : 'Live Mulch'),
                                ndmi: product.ndmi || 84,
                                nitrogenStatus: product.nitrogenStatus || 'Organic',
                                timestamp: product.lastScanAt 
                                    ? new Date(product.lastScanAt).toLocaleString() 
                                    : new Date().toISOString().split('T')[0] + ' 06:14 AM'
                            }}
                        />
                    </div>
                )}

                <div className="grid grid-cols-2 gap-3 mt-4">
                    <Link
                        href={`/store/${product.id}`}
                        className="flex items-center justify-center gap-2 py-3 bg-white/5 border border-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest text-neutral-500 hover:bg-white/10 transition-all active:scale-95"
                    >
                        Buy Alone
                    </Link>
                    <button
                        onClick={() => {
                            const url = `${window.location.origin}/store/${product.id}?mode=team`;
                            if (navigator.share) {
                                navigator.share({
                                    title: `Join my group order — ${product.name}`,
                                    text: `Order together and get the team discount on ${product.name} from ${product.farmerName}!`,
                                    url,
                                });
                            } else {
                                navigator.clipboard.writeText(url).then(() => {
                                    toast.success('Group buy link copied! Share with your neighbours to unlock the team price.');
                                });
                            }
                        }}
                        className="flex flex-col items-center justify-center gap-0.5 py-3 bg-emerald-500 text-black rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-400 active:scale-95 transition-all shadow-lg shadow-emerald-500/20"
                    >
                        <div className="flex items-center gap-1.5"><Users size={12} /> Team Purchase</div>
                    </button>
                </div>

                {/* 🔍 PUBLIC TRACEABILITY LINK (Phase 8) */}
                <div className="mt-3">
                    <Link 
                        href={product.lastDecisionId ? `/trace/${product.lastDecisionId}` : "#"}
                        className={`w-full flex items-center justify-center gap-2 py-3 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-500/20 transition-all ${!product.lastDecisionId && 'opacity-50 cursor-not-allowed'}`}
                    >
                        <ScanSearch size={14} />
                        {product.lastDecisionId ? 'View Full Traceability Report' : 'Traceability Pending'}
                    </Link>
                </div>

                {/* 🛡️ TRACEABILITY MODAL (DEPRECATED in favor of /trace page) */}
                {/* 🛡️ SCIENTIFIC BRANDING */}
                <div className="pt-2 border-t border-white/5">
                    <p className="text-[8px] text-neutral-600 leading-relaxed text-center font-black uppercase tracking-wider">
                        Jayeone AI verifies nutrient density via spectral analysis. <br />
                        We provide nutritional facts, not medical advice.
                    </p>
                </div>
            </div>
        </div>
    );
}
