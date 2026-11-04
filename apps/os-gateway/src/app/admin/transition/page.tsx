'use client';

import { useState } from "react";
import { ArrowLeft, Map, Calculator, FileCheck, ShieldCheck, Leaf, Tractor, Activity } from "lucide-react";
import Link from "next/link";

export default function AgriTransitionTracker() {
    const [chemCost, setChemCost] = useState<number>(0);
    const [isCalculating, setIsCalculating] = useState(false);

    // Dataset Isolation explicitly injected globally or per request
    const datasetType = "onboarding_transition_phase";

    const naturalEquivalentCost = chemCost * 0.3; // 70% savings

    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-neutral-50 pb-24 relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-900/10 via-neutral-950 to-neutral-950 pointer-events-none" />

            {/* Header */}
            <div className="sticky top-0 w-full bg-neutral-950/90 border-b border-white/10 backdrop-blur-2xl py-4 px-6 sm:px-8 flex justify-between items-center z-50">
                <Link href="/admin" className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group">
                    <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="text-xs font-semibold tracking-widest uppercase">Admin Hub</span>
                </Link>
                <span className="text-lg font-bold text-white flex items-center gap-2 tracking-tighter">
                    <Tractor size={18} className="text-blue-500" />
                    Agri-Transition <span className="text-blue-500 font-medium">Tracker</span>
                </span>
                <span className="px-3 py-1 bg-red-500/10 border border-red-500/20 text-red-500 rounded text-[10px] font-black uppercase tracking-widest">
                    Isolated DB Phase
                </span>
            </div>

            <main className="z-10 max-w-4xl mx-auto flex flex-col gap-8 mt-8 px-6 relative">

                {/* 1. Switch & Save Calculator */}
                <div className="w-full bg-blue-500/10 border border-blue-500/20 rounded-3xl p-6 sm:p-8 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/10 blur-3xl rounded-full pointer-events-none" />
                    <h2 className="text-xl font-bold text-white mb-2 flex items-center gap-2 relative z-10">
                        <Calculator className="text-blue-400" /> Switch & Save Calculator
                    </h2>
                    <p className="text-neutral-400 text-xs mb-6 max-w-lg relative z-10 leading-relaxed">
                        Input your current chemical span per acre. The Jayeone Alchemist will generate the Natural ZBNF equivalent cost.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative z-10">
                        {/* Left Side */}
                        <div className="bg-black/40 border border-white/5 rounded-2xl p-6">
                            <label htmlFor="transition-chem-cost" className="text-xs font-bold text-neutral-500 uppercase tracking-widest block mb-2">Current Chemical Cost (per acre)</label>
                            <div className="relative">
                                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400 font-mono">₹</span>
                                <input
                                    id="transition-chem-cost"
                                    type="number"
                                    value={chemCost ? chemCost : ''}
                                    onChange={(e) => setChemCost(Number(e.target.value))}
                                    className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-8 pr-4 text-lg font-bold text-red-400 focus:outline-none focus:border-red-500/50 transition-all font-mono"
                                    placeholder="e.g. 15000"
                                />
                            </div>
                            <p className="text-[10px] mt-2 text-neutral-500">Includes Urea, DAP, Synthetic Pesticides.</p>
                        </div>

                        {/* Right Side */}
                        <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-2xl p-6 flex flex-col justify-center">
                            <span className="text-xs font-bold text-emerald-500/50 uppercase tracking-widest block mb-2">Jayeone Natural Equivalent</span>
                            <div className="text-3xl font-black text-emerald-400 font-mono mb-1">
                                ₹{naturalEquivalentCost.toFixed(2)}
                            </div>
                            {chemCost > 0 && (
                                <p className="text-xs text-emerald-300 font-bold bg-emerald-500/10 inline-block px-2 py-1 rounded w-fit">
                                    🔥 You save ₹{(chemCost - naturalEquivalentCost).toFixed(2)} per acre (70% reduction)
                                </p>
                            )}
                        </div>
                    </div>
                </div>

                {/* 2. ROI Projected Timeline */}
                <div className="w-full bg-white/[0.02] border border-white/5 rounded-3xl p-6 sm:p-8">
                    <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                        <Activity className="text-amber-500" /> Projected 3-Year ROI
                        <span className="text-[10px] bg-white/5 px-2 py-0.5 rounded font-black tracking-widest uppercase text-neutral-500 ml-2">Soil Health Synced</span>
                    </h2>

                    <div className="grid grid-cols-3 gap-4">
                        <div className="bg-black/40 border border-white/5 rounded-2xl p-4 text-center">
                            <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-widest mb-4">Year 1 (Detox)</h3>
                            <div className="flex flex-col items-center justify-center gap-1 mb-4">
                                <span className="text-sm font-black text-red-400">-10% Yield</span>
                                <span className="text-xs text-emerald-400 font-bold">-70% Input Cost</span>
                            </div>
                            <div className="w-full bg-neutral-900 rounded-full h-1.5 overflow-hidden">
                                <div className="bg-red-500 w-1/4 h-full rounded-full" />
                            </div>
                            <p className="text-[10px] text-neutral-600 mt-2">Transition Dip</p>
                        </div>
                        <div className="bg-black/40 border border-white/5 rounded-2xl p-4 text-center">
                            <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-widest mb-4">Year 2 (Revive)</h3>
                            <div className="flex flex-col items-center justify-center gap-1 mb-4">
                                <span className="text-sm font-black text-amber-400">Baseline Yield</span>
                                <span className="text-xs text-emerald-400 font-bold">-70% Input Cost</span>
                            </div>
                            <div className="w-full bg-neutral-900 rounded-full h-1.5 overflow-hidden">
                                <div className="bg-amber-500 w-2/4 h-full rounded-full" />
                            </div>
                            <p className="text-[10px] text-neutral-600 mt-2">Soil Breathing</p>
                        </div>
                        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 text-center relative overflow-hidden">
                            <div className="absolute inset-0 bg-gradient-to-t from-emerald-500/5 to-transparent pointer-events-none" />
                            <h3 className="text-xs font-bold text-emerald-500 uppercase tracking-widest mb-4">Year 3 (Sovereign)</h3>
                            <div className="flex flex-col items-center justify-center gap-1 mb-4">
                                <span className="text-sm font-black text-emerald-400">+15% Yield</span>
                                <span className="text-xs text-emerald-400 font-bold">-70% Input Cost</span>
                            </div>
                            <div className="w-full bg-neutral-900 rounded-full h-1.5 overflow-hidden">
                                <div className="bg-emerald-500 w-full h-full rounded-full" />
                            </div>
                            <p className="text-[10px] text-emerald-500/70 mt-2">100% Soil Health Recovery</p>
                        </div>
                    </div>
                </div>

                {/* 3. Transition Passport & Trust Score */}
                <div className="w-full bg-gradient-to-br from-indigo-500/10 to-transparent border border-indigo-500/20 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row gap-8">
                    <div className="flex-1">
                        <h2 className="text-xl font-bold text-white mb-2 flex items-center gap-2">
                            <FileCheck className="text-indigo-400" /> Transition Passport
                        </h2>
                        <p className="text-neutral-400 text-xs mb-6 max-w-sm leading-relaxed">
                            Use this app for 3 years, and we will auto-generate your Organic Certification paperwork using your logged Natural Actions.
                        </p>

                        <div className="space-y-3">
                            <div className="flex items-center justify-between bg-black/40 border border-white/5 p-3 rounded-xl">
                                <span className="text-xs text-white">Applied Jeevamrutham (Recorded)</span>
                                <ShieldCheck size={14} className="text-emerald-500" />
                            </div>
                            <div className="flex items-center justify-between bg-black/40 border border-white/5 p-3 rounded-xl">
                                <span className="text-xs text-white">Mulching Verified (Photo Upload)</span>
                                <ShieldCheck size={14} className="text-emerald-500" />
                            </div>
                        </div>

                        <div className="mt-6">
                            <div className="flex justify-between items-end mb-2">
                                <span className="text-xs font-bold text-neutral-500 uppercase tracking-widest">Certification Readiness</span>
                                <span className="text-sm font-bold text-white">12%</span>
                            </div>
                            <div className="w-full bg-black rounded-full h-2 border border-white/10">
                                <div className="bg-indigo-500 h-full rounded-full w-[12%]" />
                            </div>
                        </div>
                    </div>

                    <div className="w-full md:w-64 bg-black/60 rounded-2xl border border-white/10 p-6 flex flex-col items-center justify-center relative overflow-hidden text-center">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/10 blur-3xl rounded-full pointer-events-none" />
                        <h3 className="text-[10px] font-black uppercase tracking-widest text-neutral-500 mb-4">Sovereign Trust Score</h3>
                        <div className="text-5xl font-black text-amber-500 font-mono drop-shadow-[0_0_15px_rgba(245,158,11,0.4)]">
                            48<span className="text-2xl text-amber-500/50">%</span>
                        </div>
                        <p className="text-[10px] text-neutral-400 mt-4 leading-relaxed">
                            Score increases with Proof of Work uploads. Drops if Satellite Soil Pulse detects anomalies.
                        </p>
                    </div>
                </div>

            </main>
        </div>
    );
}
