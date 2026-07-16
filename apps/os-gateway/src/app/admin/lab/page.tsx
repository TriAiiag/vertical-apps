'use client';

import { ArrowLeft, Brain, Scan, Activity, Users, Zap, Search, Monitor, Code } from "lucide-react";
import Link from "next/link";
import { AmbassadorDashboard } from "./ambassador-dashboard";
import { NerfVisionLab } from "../nerf-vision-lab";
import { MediaIntakeCard } from "../media-intake-card";
import { SystemConsciousnessFeed } from "../../../components/admin/system-consciousness-feed";

export default function AILabPage() {
    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-neutral-50 pb-24 relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-violet-900/10 via-neutral-950 to-neutral-950 pointer-events-none" />

            {/* Header */}
            <div className="sticky top-0 w-full bg-neutral-950/90 border-b border-white/10 backdrop-blur-2xl py-4 px-6 sm:px-8 flex justify-between items-center z-50">
                <Link href="/admin" className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group">
                    <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="text-xs font-semibold tracking-widest uppercase">Admin Hub</span>
                </Link>
                <span className="text-lg font-bold text-white flex items-center gap-2 tracking-tighter">
                    <Brain size={18} className="text-violet-500" />
                    AI Engineering <span className="text-neutral-500 font-medium">Lab</span>
                </span>
                <div className="flex gap-2">
                    <span className="px-3 py-1 bg-violet-500/10 border border-violet-500/20 text-violet-400 rounded-full text-[10px] font-black uppercase tracking-widest">
                        Internal Only
                    </span>
                </div>
            </div>

            <main className="z-10 max-w-5xl mx-auto flex flex-col gap-12 mt-8 px-6 relative">
                {/* 🧠 ENGINEERING OVERVIEW */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5">
                        <Scan size={20} className="text-violet-400 mb-2" />
                        <p className="text-xs text-neutral-500 font-medium uppercase tracking-widest">Neural Vision</p>
                        <p className="text-2xl font-bold text-white mt-1">Gemini 2.0</p>
                    </div>
                    <div className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5">
                        <Activity size={20} className="text-emerald-400 mb-2" />
                        <p className="text-xs text-neutral-500 font-medium uppercase tracking-widest">Arbiter Latency</p>
                        <p className="text-2xl font-bold text-white mt-1">1.2s</p>
                    </div>
                    <div className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5">
                        <Zap size={20} className="text-amber-400 mb-2" />
                        <p className="text-xs text-neutral-500 font-medium uppercase tracking-widest">Rule Engine</p>
                        <p className="text-2xl font-bold text-white mt-1">P1-P5 Active</p>
                    </div>
                </div>

                {/* 🛡️ AMBASSADOR MANAGEMENT */}
                <section>
                    <h2 className="text-sm font-black text-neutral-600 uppercase tracking-[0.3em] mb-6 flex items-center gap-3">
                        <Users size={14} /> Marketing & Field Scouts
                    </h2>
                    <AmbassadorDashboard />
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* 🔬 NERF VISION LAB */}
                    <section>
                        <h2 className="text-sm font-black text-neutral-600 uppercase tracking-[0.3em] mb-6 flex items-center gap-3">
                            <Monitor size={14} /> Vision Debugger
                        </h2>
                        <NerfVisionLab />
                    </section>

                    {/* 📡 MEDIA INTAKE */}
                    <section>
                        <h2 className="text-sm font-black text-neutral-600 uppercase tracking-[0.3em] mb-6 flex items-center gap-3">
                            <Zap size={14} /> Bulk Intake
                        </h2>
                        <MediaIntakeCard />
                    </section>
                </div>

                {/* 🔌 SYSTEM CONSCIOUSNESS */}
                <section className="pb-20">
                    <h2 className="text-sm font-black text-neutral-600 uppercase tracking-[0.3em] mb-6 flex items-center gap-3">
                        <Code size={14} /> Global Arbiter Feed
                    </h2>
                    <SystemConsciousnessFeed />
                </section>
            </main>
        </div>
    );
}
