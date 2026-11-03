"use client";

import { useState, useEffect, useMemo } from "react";
import { 
    Brain, 
    TrendingUp, 
    Activity, 
    ShieldAlert, 
    Map as MapIcon, 
    Leaf, 
    RefreshCcw,
    AlertTriangle,
    CheckCircle2,
    Calendar,
    ArrowUpRight,
    Search
} from "lucide-react";
import Link from "next/link";
import { 
    LineChart, 
    Line, 
    XAxis, 
    YAxis, 
    CartesianGrid, 
    Tooltip, 
    ResponsiveContainer, 
    PieChart, 
    Pie, 
    Cell,
    AreaChart,
    Area
} from 'recharts';

/**
 * Jayeone OS: Arbiter RL Dashboard
 * Visualizes AI Performance Drift, Regional Hotspots, and Safety Gating.
 */
export default function ArbiterDashboard() {
    const [stats, setStats] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        const fetchStats = async () => {
            setLoading(true);
            try {
                const res = await fetch('/api/admin/arbiter-stats');
                const data = await res.json();
                setStats(data);
            } catch (err) {
                console.error("Failed to load arbiter stats");
            } finally {
                setLoading(false);
            }
        };
        fetchStats();
    }, [refreshKey]);

    // Data Processing for Charts
    // 🔐 P-4 (AUDIT-CORRECTED 2026-09-03): dual-shape consumption.
    // The corrected arbiter-stats route returns EITHER:
    //   aggregated:  [{ day, avg_confidence, count }]  (RPC path, preferred)
    //   legacy:      [{ created_at, confidence }]      (fallback window
    //                before migration 20260825000011 is applied)
    // The Phase-7 zip would have fed aggregated rows into this legacy
    // consumer: item.created_at → undefined → "Invalid Date" group and
    // item.confidence → undefined → sum += 0 → trend chart all zeros,
    // drift metric NaN. This block handles both shapes explicitly.
    const trendData = useMemo(() => {
        if (!stats?.trend) return [];
        // Aggregated shape (RPC): { day, avg_confidence, count }
        if (stats.trend.length > 0 && stats.trend[0].day !== undefined) {
            return stats.trend.map((item: any) => ({
                date: new Date(item.day).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
                confidence: Math.round(Number(item.avg_confidence) || 0),
            }));
        }
        // Legacy shape: { created_at, confidence } — group by date client-side
        const groups: Record<string, { date: string, sum: number, count: number }> = {};
        stats.trend.forEach((item: any) => {
            const date = new Date(item.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
            if (!groups[date]) groups[date] = { date, sum: 0, count: 0 };
            groups[date].sum += item.confidence || 0;
            groups[date].count += 1;
        });
        return Object.values(groups).map(g => ({
            date: g.date,
            confidence: Math.round(g.sum / g.count)
        }));
    }, [stats]);

    // 🔐 P-4 (type gate): explicit element type — stats is `any`, so without
    // this the map callbacks below fail noImplicitAny (TS7006).
    const cropDistribution = useMemo<{ name: string; value: number }[]>(() => {
        if (!stats?.crops) return [];
        // 🔐 P-4 (AUDIT-CORRECTED): aggregated shape — { crop_name, count }.
        // The legacy consumer counted raw rows client-side; feeding it
        // pre-aggregated RPC rows (1 per crop) would flatten every bar
        // to 1. Detect the shape: aggregated rows carry a `count` field.
        if (stats.crops.length > 0 && stats.crops[0].count !== undefined) {
            return stats.crops.map((item: any) => ({
                name: item.crop_name || "Unknown",
                value: Number(item.count) || 0,
            }));
        }
        // Legacy shape: flat { crop_name } rows — count client-side
        const counts: Record<string, number> = {};
        stats.crops.forEach((item: any) => {
            const name = item.crop_name || "Unknown";
            counts[name] = (counts[name] || 0) + 1;
        });
        return Object.entries(counts).map(([name, value]) => ({ name, value }));
    }, [stats]);

    const COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899'];

    const driftPct = useMemo(() => {
        if (trendData.length < 2) return 0;
        const first = trendData[0].confidence;
        const last = trendData[trendData.length - 1].confidence;
        return last - first;
    }, [trendData]);

    if (loading && !stats) {
        return (
            <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <RefreshCcw className="text-emerald-500 animate-spin" size={32} />
                    <p className="text-neutral-500 text-sm font-mono uppercase tracking-widest">Syncing with Sovereign Cortex...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-neutral-950 text-white p-6 space-y-8 pb-20">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-emerald-500/20 rounded-lg text-emerald-400">
                            <Brain size={24} />
                        </div>
                        <h1 className="text-2xl font-black tracking-tight">Arbiter Intelligence Hub</h1>
                    </div>
                    <p className="text-neutral-500 text-sm">Monitoring Reinforcement Learning Drift &amp; Safety Overrides</p>
                </div>
                <div className="flex items-center gap-3">
                    <button 
                        onClick={() => setRefreshKey(k => k + 1)}
                        className="p-2.5 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-all text-neutral-400"
                    >
                        <RefreshCcw size={18} />
                    </button>
                    <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 px-4 py-2.5 rounded-xl">
                        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <span className="text-emerald-400 text-xs font-black uppercase tracking-widest">System Live</span>
                    </div>
                </div>
            </div>

            {/* High-Level Stats Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                    { label: "AI Intelligence Drift", value: `${driftPct > 0 ? '+' : ''}${driftPct}%`, icon: TrendingUp, color: "text-emerald-400", bg: "bg-emerald-400/10", trend: "Up from baseline" },
                    { label: "Active Field Scans", value: stats?.crops?.length || 0, icon: Activity, color: "text-blue-400", bg: "bg-blue-400/10", trend: "Real-time telemetry" },
                    { label: "Safety Gating Events", value: stats?.safetyCount || 0, icon: ShieldAlert, color: "text-amber-400", bg: "bg-amber-400/10", trend: "Escalated to human" },
                    { label: "Hotspot Diversity", value: cropDistribution.length, icon: MapIcon, color: "text-purple-400", bg: "bg-purple-400/10", trend: "6 Active Indian Cities" },
                ].map((card, i) => (
                    <div key={i} className="bg-white/[0.03] border border-white/5 rounded-2xl p-5 relative overflow-hidden group">
                        <div className={`absolute top-0 right-0 p-6 opacity-10 group-hover:opacity-20 transition-opacity ${card.color}`}>
                            <card.icon size={48} />
                        </div>
                        <div className="relative z-10 space-y-2">
                            <p className="text-neutral-500 text-[10px] font-black uppercase tracking-widest">{card.label}</p>
                            <h3 className={`text-3xl font-black tracking-tight ${card.color}`}>{card.value}</h3>
                            <p className="text-neutral-600 text-[10px] flex items-center gap-1">
                                <ArrowUpRight size={10} /> {card.trend}
                            </p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Main Charts Row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Confidence Drift Chart */}
                <div className="lg:col-span-2 bg-white/[0.03] border border-white/5 rounded-3xl p-6 space-y-6">
                    <div className="flex items-center justify-between">
                        <h3 className="text-sm font-black uppercase tracking-widest text-neutral-400 flex items-center gap-2">
                            <TrendingUp size={16} className="text-emerald-500" />
                            Intelligence Drift (Confidence Curve)
                        </h3>
                        <div className="flex items-center gap-4 text-[10px] font-mono text-neutral-600">
                            <span className="flex items-center gap-1"><Calendar size={10} /> Last 90 Days</span>
                        </div>
                    </div>
                    
                    <div className="h-[300px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={trendData}>
                                <defs>
                                    <linearGradient id="colorConfidence" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                                        <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#ffffff05" vertical={false} />
                                <XAxis 
                                    dataKey="date" 
                                    stroke="#ffffff20" 
                                    tick={{ fontSize: 10 }} 
                                    tickLine={false}
                                    axisLine={false}
                                />
                                <YAxis 
                                    stroke="#ffffff20" 
                                    tick={{ fontSize: 10 }} 
                                    tickLine={false}
                                    axisLine={false}
                                    domain={[0, 100]}
                                />
                                <Tooltip 
                                    contentStyle={{ backgroundColor: '#171717', border: '1px solid #ffffff10', borderRadius: '12px' }}
                                    itemStyle={{ color: '#10b981' }}
                                />
                                <Area 
                                    type="monotone" 
                                    dataKey="confidence" 
                                    stroke="#10b981" 
                                    strokeWidth={3}
                                    fillOpacity={1} 
                                    fill="url(#colorConfidence)" 
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Crop Distribution Pie */}
                <div className="bg-white/[0.03] border border-white/5 rounded-3xl p-6 space-y-6">
                    <h3 className="text-sm font-black uppercase tracking-widest text-neutral-400 flex items-center gap-2">
                        <Leaf size={16} className="text-blue-500" />
                        Scan Volume by Crop
                    </h3>
                    <div className="h-[250px] w-full flex items-center justify-center">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={cropDistribution}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={60}
                                    outerRadius={80}
                                    paddingAngle={5}
                                    dataKey="value"
                                >
                                    {cropDistribution.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip 
                                    contentStyle={{ backgroundColor: '#171717', border: '1px solid #ffffff10', borderRadius: '12px' }}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        {cropDistribution.slice(0, 4).map((item, i) => (
                            <div key={i} className="flex items-center gap-2">
                                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                                <span className="text-[10px] text-neutral-400 font-bold truncate">{item.name}</span>
                                <span className="text-[10px] text-neutral-600 ml-auto">{item.value}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Row 2: Regional Hotspots & Recent Scans */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Recent High-Risk Detections */}
                <div className="bg-white/[0.03] border border-white/5 rounded-3xl p-6 space-y-4">
                    <h3 className="text-sm font-black uppercase tracking-widest text-neutral-400 flex items-center gap-2">
                        <AlertTriangle size={16} className="text-amber-500" />
                        Critical Regional Hotspots
                    </h3>
                    <div className="space-y-3">
                        {stats?.recent?.slice(0, 5).map((item: any, i: number) => (
                            <div key={i} className="flex items-center gap-4 p-3 bg-black/20 rounded-2xl border border-white/5 hover:bg-white/5 transition-all group">
                                <div className="w-12 h-12 rounded-xl bg-neutral-900 border border-white/10 overflow-hidden flex-shrink-0">
                                    {item.image_url ? (
                                        <img src={item.image_url} alt="" className="w-full h-full object-cover" />
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center text-neutral-700">
                                            <Leaf size={20} />
                                        </div>
                                    )}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between">
                                        <p className="text-white font-bold text-sm">{item.disease_name || "Disease"} <span className="text-neutral-500 text-xs font-normal">— Conf: {item.confidence || 0}%</span></p>
                                        <span className={`text-[10px] font-black uppercase tracking-widest ${item.confidence > 80 ? 'text-emerald-500' : 'text-amber-500'}`}>
                                            {item.confidence}% Conf.
                                        </span>
                                    </div>
                                    <p className="text-neutral-600 text-[10px] flex items-center gap-1 mt-1">
                                        <MapIcon size={10} /> 
                                        {item.lat ? `${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}` : "Location Unknown"}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Safety Gating Log */}
                <div className="bg-white/[0.03] border border-white/5 rounded-3xl p-6 space-y-4">
                    <h3 className="text-sm font-black uppercase tracking-widest text-neutral-400 flex items-center gap-2">
                        <ShieldAlert size={16} className="text-purple-500" />
                        Human-in-the-Loop Interventions
                    </h3>
                    <div className="flex flex-col items-center justify-center h-full text-center space-y-4 py-8">
                        <div className="p-4 bg-purple-500/10 rounded-full text-purple-400">
                            <CheckCircle2 size={32} />
                        </div>
                        <div>
                            <p className="text-white font-bold">Safety Protocols Nominal</p>
                            <p className="text-neutral-500 text-[10px] max-w-[200px] mx-auto mt-1">
                                {stats?.safetyCount} detections were escalated to agronomists due to uncertainty or toxic compound detected.
                            </p>
                        </div>
                        <Link 
                            href="/admin/arbiter-review"
                            className="px-4 py-2 bg-white/5 border border-white/10 rounded-xl text-[10px] font-black uppercase tracking-widest text-neutral-400 hover:text-white transition-all"
                        >
                            Review Escalation Queue
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
