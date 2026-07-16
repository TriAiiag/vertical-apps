"use client"

import { useState, useEffect } from "react";
import {
    TrendingUp,
    BarChart3,
    Truck,
    ShieldCheck,
    Video,
    Zap,
    CloudRain,
    Map as MapIcon,
    ArrowRight,
    Search,
    Download,
    Eye,
    CheckCircle2,
    Clock,
    DollarSign,
    HeartPulse,
    Server,
    Cpu,
    HardDrive
} from "lucide-react";
import { getSystemHealth, SystemHealth } from "../../lib/system-watchdog";
import {
    getLogisticsForecast,
    getPurityProfitCorrelation,
    getPreSellHeatmap,
    LogisticsForecast,
    PurityProfitData,
    InventoryHeatmap,
    fastTrackTo4K,
    getEpisodeInfo,
    getGlobalPurityHeatmap,
    getGuardianLeaderboard,
    HubStaminaData,
    GuardianLeaderboardEntry
} from "../../lib/media/media-engine";
import { getSupabase } from "../../lib/supabase";

export function ExecutiveDashboard() {
    const [logistics, setLogistics] = useState<LogisticsForecast | null>(null);
    const [purityProfit, setPurityProfit] = useState<PurityProfitData[]>([]);
    const [heatmap, setHeatmap] = useState<InventoryHeatmap[]>([]);
    const [hubHeatmap, setHubHeatmap] = useState<HubStaminaData[]>([]);
    const [leaderboard, setLeaderboard] = useState<GuardianLeaderboardEntry[]>([]);
    const [pendingDocs, setPendingDocs] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isFastTracking, setIsFastTracking] = useState<string | null>(null);
    const [systemHealth, setSystemHealth] = useState<SystemHealth | null>(null);

    useEffect(() => {
        async function loadData() {
            setIsLoading(true);
            const l = await getLogisticsForecast(88, 15); // Simulate rain for Weather-Shield
            const pp = getPurityProfitCorrelation();
            const hm = getPreSellHeatmap();

            setLogistics(l);
            setPurityProfit(pp);
            setHeatmap(hm);
            setHubHeatmap(getGlobalPurityHeatmap());
            setLeaderboard(getGuardianLeaderboard());

            setPendingDocs([
                { id: "doc-1", title: "The Root of the Matter", episode: "S1 E4", status: "PENDING_APPROVAL", date: "Sunday 08:00" },
                { id: "doc-2", title: "Voices from Narpala", episode: "S1 E5", status: "DRAFTING", date: "Coming Soon" }
            ]);

            setSystemHealth(getSystemHealth());

            setIsLoading(false);
        }
        loadData();
    }, []);

    const handleFastTrack = async (id: string, url: string) => {
        setIsFastTracking(id);
        await fastTrackTo4K(url);
        setPendingDocs(prev => prev.map(d => d.id === id ? { ...d, status: "UPSCaling" } : d));
        setIsFastTracking(null);
    };

    if (isLoading) return <div className="p-12 text-neutral-500 animate-pulse font-black uppercase tracking-widest text-center">Synchronizing God-View...</div>;

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-1000">
            {/* 🏰 THE MACRO-HEADER */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div>
                    <h1 className="text-4xl font-black text-white tracking-tighter italic">Triaiiag Command Center</h1>
                    <p className="text-neutral-500 text-sm font-medium tracking-tight">The Jayeone OS "God-View" • Global Administrative Layer</p>
                </div>
                <div className="flex gap-4">
                    <div className="bg-white/5 border border-white/10 rounded-2xl px-6 py-3 flex flex-col items-end">
                        <span className="text-[10px] font-black text-neutral-600 uppercase tracking-widest leading-none mb-1">Total OS Revenue</span>
                        <span className="text-2xl font-black text-emerald-400">₹1,42,800</span>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* 🛡️ PURITY-PROFIT CORRELATION (PHASE 4.5.1) */}
                <div className="lg:col-span-2 bg-gradient-to-br from-indigo-500/10 to-purple-500/10 border border-white/10 rounded-[40px] p-8 space-y-8 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-8 opacity-5">
                        <TrendingUp size={120} className="text-indigo-500" />
                    </div>
                    <div className="flex items-center justify-between">
                        <div>
                            <h2 className="text-lg font-black text-white uppercase tracking-tighter italic">Purity-Profit Correlation</h2>
                            <p className="text-neutral-500 text-[10px] font-bold uppercase tracking-widest">Scientific Proof of our Model</p>
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1">
                                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                                <span className="text-[9px] font-black text-neutral-400 uppercase">Vitality</span>
                            </div>
                            <div className="flex items-center gap-1">
                                <div className="w-2 h-2 rounded-full bg-indigo-500" />
                                <span className="text-[9px] font-black text-neutral-400 uppercase">Revenue</span>
                            </div>
                        </div>
                    </div>

                    <div className="h-48 flex items-end justify-between gap-4 px-2">
                        {purityProfit.map((data, i) => (
                            <div key={i} className="flex-1 flex flex-col items-center gap-3 group">
                                <div className="w-full flex justify-center gap-1">
                                    {/* Vitality Bar */}
                                    <div
                                        className="w-2 bg-emerald-500/40 rounded-t-full transition-all group-hover:bg-emerald-500"
                                        style={{ height: `${data.vitality * 10}%` }}
                                    />
                                    {/* Revenue Bar */}
                                    <div
                                        className="w-2 bg-indigo-500/40 rounded-t-full transition-all group-hover:bg-indigo-500"
                                        style={{ height: `${(data.revenue / 4000) * 100}%` }}
                                    />
                                </div>
                                <div className="text-center">
                                    <p className="text-[10px] font-black text-white">{data.vitality}</p>
                                    <p className="text-[8px] font-bold text-neutral-600 uppercase tracking-tighter">V-{i + 1}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="p-4 bg-white/5 rounded-2xl border border-white/5 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <HeartPulse size={18} className="text-pink-500" />
                            <p className="text-[10px] font-bold text-neutral-400">Higher <span className="text-emerald-400 font-black">4-Judge Vitality</span> leads to <span className="text-indigo-400 font-black">42% Higher Customer Tips</span>.</p>
                        </div>
                        <ArrowRight size={14} className="text-neutral-700" />
                    </div>
                </div>

                {/* 🌦️ LOGISTICS WEATHER-SHIELD (PHASE 4.5.1) */}
                <div className="bg-[#0f0f0f] border border-white/5 rounded-[40px] p-8 flex flex-col justify-between space-y-6">
                    <div className="space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-400">
                                <Truck size={20} />
                            </div>
                            <div>
                                <h3 className="text-white font-black text-sm uppercase tracking-tighter italic">Logistics Forecast</h3>
                                <p className="text-neutral-500 text-[9px] font-bold uppercase tracking-widest">Weather-Shield Active</p>
                            </div>
                        </div>

                        {logistics && (
                            <div className="space-y-4">
                                <div className={`p-4 rounded-3xl border ${logistics.risk_level === 'high' ? 'bg-red-500/5 border-red-500/20' : 'bg-emerald-500/5 border-emerald-500/20'}`}>
                                    <div className="flex items-center gap-2 mb-2">
                                        <CloudRain size={16} className={logistics.risk_level === 'high' ? 'text-red-400' : 'text-emerald-400'} />
                                        <span className={`text-[10px] font-black uppercase tracking-widest ${logistics.risk_level === 'high' ? 'text-red-400' : 'text-emerald-400'}`}>
                                            Risk: {logistics.risk_level}
                                        </span>
                                    </div>
                                    <p className="text-white text-[11px] font-bold leading-tight">{logistics.weather_impact}</p>
                                    <p className="text-neutral-500 text-[10px] mt-2 italic">“{logistics.suggestion}”</p>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="bg-white/5 p-3 rounded-2xl border border-white/5">
                                        <p className="text-[8px] font-black text-neutral-600 uppercase tracking-widest">Delay</p>
                                        <p className="text-xl font-black text-white">+{logistics.delay_hours}h</p>
                                    </div>
                                    <div className="bg-white/5 p-3 rounded-2xl border border-white/5">
                                        <p className="text-[8px] font-black text-neutral-600 uppercase tracking-widest">Trucks</p>
                                        <p className="text-xl font-black text-white">4 Active</p>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                    <button className="w-full py-4 bg-blue-500 text-white font-black text-[10px] uppercase tracking-widest rounded-2xl hover:scale-105 active:scale-95 transition-all shadow-xl shadow-blue-500/10">
                        Route Management
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* 🗺️ PRE-SELL HEATMAP (PHASE 4.5.1) */}
                <div className="bg-white/[0.03] border border-white/10 rounded-[40px] p-8 space-y-6">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <MapIcon className="text-emerald-400" size={24} />
                            <div>
                                <h3 className="text-white font-black text-sm uppercase tracking-tighter italic">Pre-Sell Heatmap</h3>
                                <p className="text-neutral-500 text-[9px] font-bold uppercase tracking-widest">Market Readiness Forecast</p>
                            </div>
                        </div>
                        <Search size={18} className="text-neutral-700" />
                    </div>

                    <div className="space-y-4">
                        {heatmap.map((loc, i) => (
                            <div key={i} className="bg-black/20 border border-white/5 p-4 rounded-3xl flex items-center justify-between group hover:border-emerald-500/30 transition-all">
                                <div className="flex items-center gap-4">
                                    <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20 overflow-hidden relative">
                                        <div className="absolute inset-0 bg-emerald-500/20 transition-all" style={{ height: `${loc.growth_stage * 100}%` }} />
                                        <ShieldCheck size={16} className="text-emerald-400 z-10" />
                                    </div>
                                    <div>
                                        <p className="text-white text-[11px] font-black uppercase tracking-widest">{loc.location}</p>
                                        <div className="flex items-center gap-2 mt-1">
                                            <span className="text-neutral-600 text-[9px] font-bold uppercase">Ready:</span>
                                            <span className="text-emerald-400 text-[10px] font-black">{loc.market_readiness_date}</span>
                                        </div>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <p className="text-white text-lg font-black">{Math.round(loc.growth_stage * 100)}%</p>
                                    <p className="text-neutral-600 text-[8px] font-black uppercase">Growth Stage</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* 🎞️ MEDIA CONTROL TOWER (PHASE 4.5.1) */}
                <div className="bg-[#0a0a0a] border border-white/10 rounded-[40px] p-8 space-y-6 flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between mb-6">
                            <div className="flex items-center gap-3">
                                <Video className="text-indigo-400" size={24} />
                                <div>
                                    <h3 className="text-white font-black text-sm uppercase tracking-tighter italic">Media Control Tower</h3>
                                    <p className="text-neutral-500 text-[9px] font-bold uppercase tracking-widest">Content Orchestration</p>
                                </div>
                            </div>
                            <span className="text-[10px] font-black text-neutral-700 uppercase bg-neutral-900 px-3 py-1 rounded-full">3 Queueing</span>
                        </div>

                        <div className="space-y-4">
                            {pendingDocs.map((doc) => (
                                <div key={doc.id} className="p-4 bg-white/5 border border-white/5 rounded-3xl flex items-center justify-between group">
                                    <div className="flex items-center gap-4">
                                        <div className="w-12 h-12 bg-indigo-500/10 rounded-2xl flex items-center justify-center text-indigo-400 border border-indigo-500/10">
                                            <Download size={18} />
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <span className="text-[8px] font-black bg-indigo-500 text-white px-1.5 py-0.5 rounded uppercase">{doc.episode}</span>
                                                <p className="text-white text-[11px] font-black uppercase tracking-widest">{doc.title}</p>
                                            </div>
                                            <p className="text-neutral-500 text-[9px] font-bold mt-1 uppercase tracking-tighter">{doc.date} Release</p>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => handleFastTrack(doc.id, "mock_video.mp4")}
                                        disabled={isFastTracking === doc.id || doc.status === "UPSCaling"}
                                        className="p-2.5 bg-indigo-500 text-white rounded-xl hover:scale-110 active:scale-90 transition-all shadow-lg shadow-indigo-500/20 disabled:opacity-20"
                                        title="Fast-Track to 4K"
                                    >
                                        {isFastTracking === doc.id ? (
                                            <Zap size={14} className="animate-pulse" fill="currentColor" />
                                        ) : doc.status === "UPSCaling" ? (
                                            <Clock size={14} className="animate-spin" />
                                        ) : (
                                            <Zap size={14} fill="currentColor" />
                                        )}
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="bg-white/5 p-4 rounded-3xl border border-white/5 flex items-center justify-between group cursor-pointer hover:bg-white/10 transition-all">
                        <div className="flex items-center gap-3">
                            <Eye size={18} className="text-neutral-500 group-hover:text-white transition-colors" />
                            <span className="text-[10px] font-black text-neutral-400 group-hover:text-white uppercase tracking-widest">Global Brand Review</span>
                        </div>
                        <CheckCircle2 size={16} className="text-neutral-800 group-hover:text-emerald-400 transition-colors" />
                    </div>
                </div>
            </div>

            {/* 🌍 GLOBAL PURITY HEATMAP & GUARDIAN LEADERBOARD (PHASE 4.5.2) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Global Purity Heatmap */}
                <div className="bg-[#0f0f0f] border border-emerald-500/20 rounded-[40px] p-8 space-y-6 shadow-[0_0_30px_rgba(16,185,129,0.05)]">
                    <div className="flex items-center gap-3 mb-2">
                        <MapIcon className="text-emerald-500" size={24} />
                        <div>
                            <h3 className="text-white font-black text-sm uppercase tracking-tighter italic">Global Purity Heatmap</h3>
                            <p className="text-emerald-500/70 text-[9px] font-bold uppercase tracking-widest">Regional Bio-Security Shield</p>
                        </div>
                    </div>
                    <div className="space-y-4">
                        {hubHeatmap.map((hub, i) => (
                            <div key={i} className="bg-black/40 border border-white/5 p-5 rounded-3xl flex items-center justify-between group hover:border-emerald-500/20 transition-all relative overflow-hidden">
                                <div className="absolute inset-0 bg-gradient-to-r from-emerald-500/5 to-transparent w-full h-full" style={{ width: `${hub.stamina_score}%` }} />
                                <div className="relative z-10 w-full flex items-center justify-between">
                                    <div>
                                        <h4 className="text-white text-[13px] font-black uppercase tracking-widest">{hub.hub_name}</h4>
                                        <div className="flex flex-wrap items-center gap-4 mt-2">
                                            <span className="text-[9px] text-neutral-500 uppercase font-bold tracking-tight">Batches: <span className="text-white">{hub.total_batches}</span></span>
                                            <span className="text-[9px] text-neutral-500 uppercase font-bold tracking-tight">Rhythm: <span className={hub.rhythm_stability >= 90 ? 'text-emerald-400' : 'text-amber-500'}>{hub.rhythm_stability}%</span></span>
                                            <span className="text-[9px] text-neutral-500 uppercase font-bold tracking-tight">Foundation: <span className="text-blue-400">{hub.soil_contrast_convergence}%</span></span>
                                            <span className="text-[9px] text-neutral-500 uppercase font-bold tracking-tight">Triple-Pulse: <span className={hub.triple_pulse_compliance === 100 ? 'text-emerald-400 font-black' : 'text-emerald-500/50'}>{hub.triple_pulse_compliance}%</span></span>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-3xl font-black text-emerald-400 leading-none">{hub.stamina_score}</p>
                                        <p className="text-[8px] font-black text-neutral-500 uppercase tracking-widest mt-1">Stamina</p>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Guardian Leaderboard */}
                <div className="bg-white/[0.03] border border-white/10 rounded-[40px] p-8 space-y-6">
                    <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-3">
                            <ShieldCheck className="text-amber-500" size={24} />
                            <div>
                                <h3 className="text-white font-black text-sm uppercase tracking-tighter italic">Guardian Leaderboard</h3>
                                <p className="text-amber-500/70 text-[9px] font-bold uppercase tracking-widest">Grandmaster Legacy Ranking</p>
                            </div>
                        </div>
                        <span className="bg-amber-500/10 text-amber-500 text-[9px] font-black px-3 py-1 uppercase tracking-widest rounded-full border border-amber-500/20">Elite Verified</span>
                    </div>

                    <div className="space-y-3">
                        {leaderboard.map((guardian, i) => (
                            <div key={i} className={`p-4 rounded-2xl border flex items-center justify-between transition-all ${i === 0 ? 'bg-amber-500/10 border-amber-500/30' : 'bg-black/30 border-white/5'}`}>
                                <div className="flex items-center gap-4">
                                    <div className={`text-xl font-black ${i === 0 ? 'text-amber-400' : 'text-neutral-600'}`}>
                                        #{i + 1}
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h4 className={`font-black uppercase tracking-widest ${i === 0 ? 'text-amber-400 text-[13px]' : 'text-white text-[12px]'}`}>
                                                {guardian.farmer_name}
                                            </h4>
                                            {i === 0 && <span className="text-[8px] bg-amber-500 text-black font-black px-1.5 py-0.5 rounded leading-none uppercase">Apex</span>}
                                        </div>
                                        <p className="text-[9px] font-bold text-neutral-500 uppercase tracking-tighter mt-1">
                                            {guardian.hub} • {guardian.crop_species}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-6">
                                    <div className="hidden sm:block text-right">
                                        <p className="text-[11px] font-black text-white">{guardian.streak_days} / {guardian.total_crop_days}</p>
                                        <p className="text-[8px] font-bold text-neutral-600 uppercase tracking-widest">Day Streak</p>
                                    </div>
                                    <div className="text-right">
                                        <div className="flex items-center gap-1 justify-end">
                                            <p className="text-lg font-black text-amber-500">{guardian.supreme_badges}</p>
                                            <span className="text-amber-500/50 text-[10px]">🏆</span>
                                        </div>
                                        <p className="text-[8px] font-bold text-neutral-600 uppercase tracking-widest">Grandmasters</p>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="flex items-center justify-between pt-4 border-t border-white/5">
                        <p className="text-[9px] font-medium text-neutral-500 italic">"The legacy of the Master is measured by their unbroken rhythm."</p>
                    </div>
                </div>
            </div>

            {/* 🛡️ INTELLIGENCE HEALTH & WATCHDOG */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 bg-emerald-500/5 border border-emerald-500/10 rounded-[32px] p-8 flex flex-col md:flex-row items-center justify-between gap-8">
                    <div className="flex items-center gap-6">
                        <div className="w-16 h-16 bg-emerald-500/20 rounded-full flex items-center justify-center text-emerald-400 border border-emerald-500/20">
                            <ShieldCheck size={32} />
                        </div>
                        <div>
                            <h4 className="text-lg font-black text-white italic uppercase tracking-tighter">Intelligence Health: 99.4%</h4>
                            <p className="text-neutral-500 text-[10px] font-bold uppercase tracking-widest mt-1">The 85% GATE is enforced across all endpoints</p>
                        </div>
                    </div>
                    <div className="flex gap-8">
                        <div className="text-center">
                            <p className="text-2xl font-black text-white">42</p>
                            <p className="text-[8px] font-black text-neutral-600 uppercase tracking-widest">Master Verified</p>
                        </div>
                        <div className="text-center">
                            <p className="text-2xl font-black text-emerald-400">128</p>
                            <p className="text-[8px] font-black text-neutral-600 uppercase tracking-widest">AI Syncs Correct</p>
                        </div>
                    </div>
                </div>

                {/* 🛰️ SYSTEM WATCHDOG (PHASE 4.6.0) */}
                <div className={`border rounded-[32px] p-8 space-y-4 ${systemHealth?.status === 'CRITICAL' ? 'bg-red-500/10 border-red-500/20' : 'bg-white/5 border-white/10'}`}>
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <Server className={systemHealth?.status === 'CRITICAL' ? 'text-red-400' : 'text-neutral-500'} size={20} />
                            <h4 className="text-white font-black text-sm uppercase tracking-tighter italic">Asus TUF Health</h4>
                        </div>
                        <span className={`text-[8px] font-black px-2 py-0.5 rounded-full uppercase ${systemHealth?.status === 'CRITICAL' ? 'bg-red-500 text-white' : 'bg-emerald-500/20 text-emerald-400'}`}>
                            {systemHealth?.status || 'OPTIMAL'}
                        </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                        <div className="bg-black/20 p-3 rounded-2xl border border-white/5 text-center">
                            <Cpu size={12} className="mx-auto mb-1 text-neutral-600" />
                            <p className="text-white text-sm font-black">{systemHealth?.thermalLoad}°C</p>
                            <p className="text-[7px] font-black text-neutral-600 uppercase">Thermal</p>
                        </div>
                        <div className="bg-black/20 p-3 rounded-2xl border border-white/5 text-center">
                            <Zap size={12} className="mx-auto mb-1 text-neutral-600" />
                            <p className="text-white text-sm font-black">{systemHealth?.queueDepth}</p>
                            <p className="text-[7px] font-black text-neutral-600 uppercase">Queue</p>
                        </div>
                        <div className="bg-black/20 p-3 rounded-2xl border border-white/5 text-center">
                            <HardDrive size={12} className="mx-auto mb-1 text-neutral-600" />
                            <p className="text-white text-sm font-black">{systemHealth?.storageAvailable}G</p>
                            <p className="text-[7px] font-black text-neutral-600 uppercase">Disk</p>
                        </div>
                    </div>

                    <p className="text-[9px] text-neutral-500 italic leading-tight">
                        “{systemHealth?.message}”
                    </p>
                </div>
            </div>
        </div>
    );
}
