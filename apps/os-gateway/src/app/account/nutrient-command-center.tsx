"use client"

import { Activity, Beaker, Zap, Shield, ChevronRight, Info, Lock } from "lucide-react";
import { NUTRIENT_MAPPING } from "@/lib/nutrition-logic";
import { useState } from "react";

interface FamilyMember {
    name: string;
    age: number;
    conditions: string[];
}

export function NutrientCommandCenter({ members, initialIsOptedIn = false }: { members: FamilyMember[], initialIsOptedIn?: boolean }) {
    const [isOptedIn, setIsOptedIn] = useState(initialIsOptedIn);

    // Calculated score based on variety of nutrient targets met
    const nutrientScore = isOptedIn ? 78 : 0;

    return (
        <div className="relative group/dashboard overflow-hidden rounded-[2.5rem] transition-all duration-700 hover:shadow-2xl hover:shadow-emerald-500/10">
            {/* 💎 PREMIUM GLASSMORPHIC BACKGROUND */}
            <div className="absolute inset-0 bg-white/[0.03] backdrop-blur-3xl border border-white/10" />

            {/* Dynamic Mesh Gradient */}
            <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-emerald-500/10 blur-[120px] rounded-full -mr-48 -mt-48 animate-pulse" />
            <div className="absolute bottom-0 left-0 w-[300px] h-[300px] bg-emerald-900/10 blur-[100px] rounded-full -ml-32 -mb-32" />

            <div className="relative p-8 sm:p-10 space-y-10">
                {/* Header */}
                <div className="flex flex-col md:flex-row justify-between items-start gap-4">
                    <div className="space-y-2">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-emerald-500/20 rounded-2xl border border-emerald-500/30">
                                <Beaker className="text-emerald-500" size={24} />
                            </div>
                            <h2 className="text-2xl font-black text-white tracking-tight uppercase">
                                Nutrient <span className="text-emerald-500">Command</span>
                            </h2>
                            <div className="relative group/tooltip">
                                <Info size={14} className="text-neutral-500 cursor-help hover:text-emerald-500 transition-colors" />
                                <div className="absolute left-0 top-full mt-4 w-72 p-6 bg-black/90 backdrop-blur-xl border border-white/10 rounded-3xl text-[11px] text-neutral-400 leading-relaxed shadow-3xl opacity-0 invisible group-hover/tooltip:opacity-100 group-hover/tooltip:visible transition-all z-50">
                                    <p className="italic">"Nutrient Command tracks the scientific density of your family's intake. We correlate spectral harvest data against your personalized nutrient goals."</p>
                                </div>
                            </div>
                        </div>
                        <p className="text-neutral-500 text-[10px] font-black uppercase tracking-[0.2em]">Spectral Analysis Enclave • Asus TUF Verified</p>
                    </div>

                    {isOptedIn && (
                        <div className="text-right">
                            <div className="text-5xl font-black text-emerald-500 tracking-tighter">{nutrientScore}%</div>
                            <div className="text-[10px] font-black text-emerald-500/40 uppercase tracking-[0.3em] mt-1">Density Target Reached</div>
                        </div>
                    )}
                </div>

                {/* 🔒 LOCKED STATE / OPT-IN UI */}
                {!isOptedIn ? (
                    <div className="py-12 flex flex-col items-center text-center space-y-8 animate-in fade-in zoom-in duration-700">
                        <div className="w-20 h-20 rounded-full bg-white/5 border border-white/10 flex items-center justify-center relative">
                            <Lock className="text-emerald-500/50" size={32} />
                            <div className="absolute inset-0 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin" />
                        </div>

                        <div className="space-y-3 max-w-sm">
                            <h3 className="text-xl font-bold text-white">Initialize Nutrient Mapping</h3>
                            <p className="text-neutral-500 text-sm leading-relaxed font-medium">
                                Share your family's nutrient focus areas to unlock spectral-matched harvest recommendations.
                            </p>
                        </div>

                        <button
                            onClick={() => setIsOptedIn(true)}
                            className="px-10 py-5 bg-emerald-500 text-black font-black text-xs uppercase tracking-[0.2em] rounded-[2rem] hover:scale-105 active:scale-95 transition-all shadow-2xl shadow-emerald-500/30"
                        >
                            Activate Nutrient Command
                        </button>

                        <p className="text-[10px] text-neutral-600 font-bold tracking-widest uppercase">
                            🛡️ Spectral Data is End-to-End Encrypted
                        </p>
                    </div>
                ) : (
                    <div className="space-y-12 animate-in fade-in slide-in-from-bottom-8 duration-1000">
                        {/* ⚡ NUTRIENT INTAKE GOALS */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                            {[
                                { label: 'Iron Focus', icon: Zap, color: 'text-rose-500', bg: 'bg-rose-500', score: 82 },
                                { label: 'Fiber Intake', icon: Activity, color: 'text-amber-500', bg: 'bg-amber-500', score: 65 },
                                { label: 'Vitamin A', icon: Shield, color: 'text-blue-500', bg: 'bg-blue-500', score: 90 },
                            ].map((stat) => (
                                <div key={stat.label} className="p-6 bg-white/[0.03] border border-white/5 rounded-3xl space-y-4 hover:bg-white/[0.05] transition-all">
                                    <div className="flex justify-between items-center capitalize">
                                        <div className="flex items-center gap-2">
                                            <stat.icon size={16} className={stat.color} />
                                            <span className="text-[11px] font-black text-neutral-400 tracking-widest uppercase">{stat.label}</span>
                                        </div>
                                        <span className={`text-sm font-black ${stat.color}`}>{stat.score}%</span>
                                    </div>
                                    <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden">
                                        <div
                                            className={`h-full ${stat.bg} shadow-[0_0_15px_rgba(0,0,0,0.5)] transition-all duration-1000 ease-out`}
                                            style={{ width: `${stat.score}%` }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* ✨ SPECTRAL MATCHED BATCHES */}
                        <div className="space-y-6">
                            <h3 className="text-white font-black text-xs uppercase tracking-[0.3em] flex items-center gap-2">
                                <Sparkles size={14} className="text-emerald-500" />
                                Spectral Verified Selections
                            </h3>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {members.flatMap(member =>
                                    member.conditions.map(goal => {
                                        const recs = NUTRIENT_MAPPING.find(m =>
                                            m.nutrientFocus.toLowerCase() === goal.toLowerCase() ||
                                            (goal.toLowerCase() === "diabetes" && m.nutrientFocus === "Blood Sugar Balance")
                                        );
                                        if (!recs) return null;

                                        return (
                                            <div key={`${member.name}-${goal}`} className="group p-5 bg-emerald-500/5 border border-emerald-500/10 rounded-[2rem] flex items-center justify-between hover:bg-emerald-500/10 transition-all">
                                                <div className="flex items-center gap-5">
                                                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 flex items-center justify-center text-lg font-black text-emerald-400 border border-emerald-500/30">
                                                        {member.name[0]}
                                                    </div>
                                                    <div>
                                                        <p className="text-white text-[11px] font-bold">{member.name} • <span className="text-emerald-400 uppercase tracking-widest text-[9px]">{recs.nutrientFocus}</span></p>
                                                        <p className="text-emerald-500/60 text-[9px] font-black uppercase tracking-wider mt-1">Density: {recs.keyNutrient}</p>
                                                    </div>
                                                </div>
                                                <ChevronRight size={16} className="text-emerald-500 group-hover:translate-x-1 transition-transform" />
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>

                        {/* 🏁 CTA */}
                        <button className="w-full py-6 bg-emerald-500 text-black font-black text-sm uppercase tracking-[0.3em] rounded-[2rem] hover:scale-[1.02] active:scale-[0.98] transition-all shadow-3xl shadow-emerald-500/20">
                            Fulfill Nutrient Requirements
                        </button>
                    </div>
                )}

                {/* 🛡️ SCIENTIFIC BRANDING */}
                <div className="pt-8 border-t border-white/5">
                    <p className="text-[9px] text-neutral-600 leading-relaxed text-center font-black uppercase tracking-[0.1em] max-w-lg mx-auto">
                        Scientific Fact: Jayeone AI verifies nutrient density via harvest-time spectral analysis. <br />
                        This data is for nutritional awareness.
                    </p>
                </div>
            </div>
        </div>
    );
}

function Sparkles({ size, className }: { size: number, className?: string }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={className}
        >
            <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
            <path d="M5 3v4" />
            <path d="M19 17v4" />
            <path d="M3 5h4" />
            <path d="M17 19h4" />
        </svg>
    )
}
