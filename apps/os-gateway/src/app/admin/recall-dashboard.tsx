"use client"

import { useState, useEffect } from "react";
import {
    Activity,
    TrendingUp,
    Zap,
    ShieldCheck,
    BrainCircuit,
    History
} from "lucide-react";
import { getVaultStats } from "../../lib/ai/intelligence-vault";

export function RecallDashboard() {
    const [stats, setStats] = useState<any>({ total: 0, recalls: 0, successRate: 100 });

    useEffect(() => {
        let isMounted = true;
        const fetchStats = async () => {
            const data = await getVaultStats();
            if (isMounted) {
                setStats(data);
            }
        };

        fetchStats(); // Initial fetch

        const interval = setInterval(fetchStats, 5000); // Polling
        return () => {
            isMounted = false;
            clearInterval(interval);
        };
    }, []);

    return (
        <div className="p-8 space-y-8 bg-black min-h-screen text-white">
            <header className="flex items-center justify-between border-b border-white/10 pb-8">
                <div>
                    <h2 className="text-3xl font-black tracking-tighter flex items-center gap-3">
                        <BrainCircuit className="text-blue-500" size={32} />
                        Intelligence Recall Monitor
                    </h2>
                    <p className="text-neutral-500 text-xs font-bold uppercase tracking-widest mt-2 italic">
                        Phase 4.2.9: The 85% Universal Standard Calibration
                    </p>
                </div>
                <div className="flex items-center gap-4">
                    <div className="px-4 py-2 bg-blue-500/10 border border-blue-500/20 rounded-xl">
                        <p className="text-[10px] font-black text-blue-400 uppercase">System Status</p>
                        <p className="text-sm font-bold">Optimizing Distillation</p>
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white/5 border border-white/10 rounded-3xl p-6 space-y-4">
                    <History className="text-neutral-500" size={24} />
                    <div>
                        <p className="text-4xl font-black">{stats.total}</p>
                        <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Total Intelligence Logs</p>
                    </div>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-3xl p-6 space-y-4">
                    <Zap className="text-amber-500" size={24} />
                    <div>
                        <p className="text-4xl font-black">{stats.recalls}</p>
                        <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Teacher Recalls (Gemini)</p>
                    </div>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-3xl p-6 space-y-4">
                    <TrendingUp className="text-emerald-500" size={24} />
                    <div>
                        <p className="text-4xl font-black">{Math.round(stats.successRate)}%</p>
                        <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">Student Autonomy Rate</p>
                    </div>
                </div>
            </div>

            <div className="bg-white/[0.03] border border-white/10 rounded-[40px] p-8 space-y-8">
                <div className="flex items-center justify-between">
                    <div>
                        <h3 className="text-xl font-black tracking-tight">The Learning Curve</h3>
                        <p className="text-neutral-500 text-xs mt-1 italic">Real-time distillation performance across Narpala Clusters</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full bg-blue-500"></span>
                        <span className="text-[10px] font-black uppercase tracking-widest">Student Accuracy</span>
                    </div>
                </div>

                <div className="h-64 flex items-end justify-between gap-4 px-4 border-b border-white/5 pb-2">
                    {[45, 62, 58, 75, 82, stats.successRate].map((val, i) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-4 group">
                            <div
                                className="w-full bg-gradient-to-t from-blue-500/10 to-blue-500 rounded-t-xl transition-all duration-1000 group-hover:brightness-125"
                                style={{ height: `${val}%` }}
                            ></div>
                            <span className="text-[10px] font-black text-neutral-600 uppercase">Day {i + 1}</span>
                        </div>
                    ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-8 border-t border-white/5">
                    <div className="space-y-4">
                        <h4 className="text-[10px] font-black uppercase text-blue-400 flex items-center gap-2 tracking-[0.2em]">
                            <ShieldCheck size={14} /> Active Distillation Priority
                        </h4>
                        <div className="space-y-3">
                            {["Leaf Restoration", "Soil Biology Mapping", "Water Cycles"].map(item => (
                                <div key={item} className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5">
                                    <span className="text-sm font-bold">{item}</span>
                                    <span className="text-[10px] font-black text-emerald-500 uppercase">Collecting...</span>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="space-y-4">
                        <h4 className="text-[10px] font-black uppercase text-amber-500 flex items-center gap-2 tracking-[0.2em]">
                            <Activity size={14} /> Recall Clusters (Last 24h)
                        </h4>
                        <div className="space-y-3 opacity-50">
                            <div className="p-4 bg-white/5 rounded-2xl border border-white/5 flex justify-between items-center">
                                <span className="text-sm font-bold italic">No major clusters detected</span>
                                <span className="text-[10px] font-black uppercase">Stabilized</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
