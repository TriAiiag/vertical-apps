"use client";

import { ArrowLeft, ArrowRight, Leaf, Activity, ShieldCheck, Settings, Zap, Search, Upload, Globe, Droplets, MapPin, Cuboid, Brain } from "lucide-react";
import Link from "next/link";
import { AddProductForm } from "./add-product-form";
import { FarmerVerificationForm } from "./farmer-verification";
import { LiveHarvestTicker } from "../store/live-harvest-ticker";
import { FarmerDashboardHub } from "./farmer-dashboard-hub";
import { MultiPlotMap } from "../../components/shared/multi-plot-map";
import { OrdersDashboard } from "./orders-dashboard";
import { AdminGate } from "./admin-gate";

export default function FarmerDashboard() {
    return (
        <AdminGate>
        <div className="min-h-screen bg-neutral-950 font-sans text-neutral-50 pb-24 relative overflow-hidden">
            <LiveHarvestTicker />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-900/10 via-neutral-950 to-neutral-950 pointer-events-none" />

            {/* Header */}
            <div className="sticky top-0 w-full bg-neutral-950/90 border-b border-white/10 backdrop-blur-2xl py-4 px-6 sm:px-8 flex justify-between items-center z-50">
                <Link href="/store" className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group">
                    <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="text-xs font-semibold tracking-widest uppercase">Storefront</span>
                </Link>
                <span className="text-lg font-bold text-white flex items-center gap-2 tracking-tighter">
                    <Leaf size={18} className="text-emerald-500" />
                    Farmer Hub <span className="text-neutral-500 font-medium">Daily Pulse</span>
                </span>
                <Link href="/store" target="_blank" className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full font-semibold text-white text-xs transition-all inline-flex items-center gap-1.5">
                    View Store <ArrowRight size={14} className="text-emerald-500" />
                </Link>
            </div>

            <main className="z-10 max-w-4xl mx-auto flex flex-col gap-12 mt-8 px-6 relative">

                {/* 🛒 THE DAILY PULSE (Primary Focus) */}
                <FarmerDashboardHub />

                <div className="h-px w-full bg-gradient-to-r from-transparent via-white/10 to-transparent" />

                {/* 🛡️ SECONDARY ADMIN TOOLS */}
                <div className="space-y-8 pb-10">
                    <div className="flex justify-between items-center">
                        <h2 className="text-sm font-black text-neutral-600 uppercase tracking-[0.3em] flex items-center gap-3">
                            <Settings size={14} /> Admin & Operations
                        </h2>
                        <Link href="/admin/lab" className="px-4 py-1.5 bg-violet-500/10 border border-violet-500/20 text-violet-400 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-violet-500/20 transition-all flex items-center gap-2">
                            <Activity size={12} /> Open AI Lab
                        </Link>
                        <Link href="/admin/arbiter-dashboard" className="px-4 py-1.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-emerald-500/20 transition-all flex items-center gap-2">
                            <Brain size={12} /> Arbiter Hub
                        </Link>
                        <Link href="/admin/pnl" className="px-4 py-1.5 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-amber-500/20 transition-all flex items-center gap-2">
                            Daily P&L Ledger
                        </Link>
                        <Link href="/admin/executive" className="px-4 py-1.5 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-indigo-500/20 transition-all flex items-center gap-2">
                            <Zap size={12} /> Executive View
                        </Link>
                    </div>

                    <div className="grid grid-cols-1 gap-8">
                        {/* 🛰️ SATELLITE SOIL PULSE (Phase 4.5.12) */}
                        <div className="w-full bg-emerald-500/10 border border-emerald-500/20 rounded-3xl p-6 sm:p-8 relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-8 opacity-10 group-hover:opacity-20 transition-opacity">
                                <Globe size={64} className="text-emerald-500" />
                            </div>
                            <h2 className="text-lg font-bold text-white tracking-tight mb-4 flex items-center gap-2 relative z-10">
                                <Globe className="text-blue-400" size={18} />
                                Satellite Soil Pulse <span className="text-[10px] bg-blue-500/20 text-blue-300 font-bold px-2 py-0.5 rounded-full uppercase tracking-widest ml-1">ISRO / VIC Feed</span>
                            </h2>
                            <div className="flex flex-col gap-3 relative z-10">
                                <div className="flex justify-between items-center bg-black/40 p-4 rounded-xl border border-white/5">
                                    <div className="flex items-center gap-3">
                                        <MapPin size={16} className="text-neutral-500" />
                                        <div>
                                            <p className="text-xs text-neutral-400 font-bold uppercase tracking-widest">Target Coordinates</p>
                                            <p className="text-sm text-white font-mono mt-0.5">14.7312° N, 77.8183° E (Narpala)</p>
                                        </div>
                                    </div>
                                </div>
                                <div className="flex justify-between items-center bg-black/40 p-4 rounded-xl border border-emerald-500/30">
                                    <div className="flex items-center gap-3">
                                        <Droplets size={16} className="text-emerald-500" />
                                        <div>
                                            <p className="text-xs text-neutral-400 font-bold uppercase tracking-widest">Vic Soil Moisture Index</p>
                                            <p className="text-sm text-emerald-400 font-bold mt-0.5">22.4% (Optimal)</p>
                                        </div>
                                    </div>
                                    <span className="text-xs text-neutral-500 bg-white/5 px-2 py-1 rounded">Updated: 10 mins ago</span>
                                </div>
                            </div>
                        </div>


                        {/* 🌱 AGRI-TRANSITION TRACKER MVP (PHASE 4.9.5) */}
                        <Link href="/admin/transition" className="w-full bg-blue-500/10 border border-blue-500/20 rounded-3xl p-6 sm:p-8 hover:bg-blue-500/20 transition-all flex flex-col justify-between group overflow-hidden relative">
                            <div className="absolute top-0 right-0 p-8 opacity-10 translate-x-4 opacity-10 blur-xl pointer-events-none">
                                <ShieldCheck size={100} className="text-blue-500" />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-white tracking-tight mb-2 flex items-center gap-2">
                                    <ShieldCheck className="text-blue-400" size={18} />
                                    Agri-Transition Tracker <span className="text-[10px] bg-red-500/20 text-red-400 px-2 py-0.5 rounded font-black uppercase tracking-widest ml-1">SaaS Model</span>
                                </h2>
                                <p className="text-neutral-400 text-xs leading-relaxed max-w-sm mb-4">
                                    A conversion engine for chemical farmers. Features ROI timelines, Switch & Save calculators, and Sovereign Certification prep.
                                </p>
                            </div>
                            <div className="mt-4 flex items-center gap-3">
                                <span className="text-xs font-bold text-blue-400 flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                                    Open Tracker <ArrowRight size={14} />
                                </span>
                            </div>
                        </Link>
                        
                        {/* Sovereign Plots Map */}
                        <div className="w-full bg-white/[0.01] border border-white/[0.05] rounded-3xl p-6 sm:p-8">
                            <h2 className="text-lg font-bold text-white tracking-tight mb-6 flex items-center gap-2">
                                <MapPin className="text-blue-500" size={18} />
                                Sovereign Plots Mapping
                            </h2>
                            <MultiPlotMap />
                        </div>

                        {/* Farmer Verification */}
                        <div className="w-full bg-white/[0.01] border border-white/[0.05] rounded-3xl p-6 sm:p-8">
                            <h2 className="text-lg font-bold text-white tracking-tight mb-6 flex items-center gap-2">
                                <ShieldCheck className="text-amber-500" size={18} />
                                Identity & Farm Verification
                            </h2>
                            <FarmerVerificationForm />
                        </div>

                        {/* Inventory Management */}
                        <div className="w-full bg-white/[0.01] border border-white/[0.05] rounded-3xl p-6 sm:p-8">
                            <h2 className="text-lg font-bold text-white tracking-tight mb-6 flex items-center gap-2">
                                🌿 Update Shop Catalog
                            </h2>
                            <AddProductForm />
                        </div>

                        {/* Direct Orders Dashboard */}
                        <div className="w-full bg-white/[0.01] border border-white/[0.05] rounded-3xl p-6 sm:p-8">
                            <h2 className="text-lg font-bold text-white tracking-tight mb-6 flex items-center gap-2">
                                📦 Active Harvests & Deliveries
                            </h2>
                            <OrdersDashboard />
                        </div>
                    </div>
                </div>
            </main>
        </div>
        </AdminGate>
    );
}
