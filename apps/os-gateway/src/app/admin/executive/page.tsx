"use client"

import { ExecutiveDashboard } from "../executive-dashboard";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export default function ExecutivePage() {
    return (
        <div className="min-h-screen bg-black font-sans text-neutral-50 pb-24 relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/20 via-black to-black pointer-events-none" />

            {/* Header */}
            <div className="sticky top-0 w-full bg-black/80 border-b border-white/5 backdrop-blur-2xl py-4 px-6 sm:px-8 flex justify-between items-center z-50">
                <Link href="/admin" className="flex items-center gap-2 text-neutral-500 hover:text-white transition-colors group">
                    <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="text-xs font-semibold tracking-widest uppercase italic">Admin Hub</span>
                </Link>
                <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">Live OS Stream</span>
                </div>
            </div>

            <main className="z-10 max-w-6xl mx-auto mt-12 px-6 relative">
                <ExecutiveDashboard />
            </main>
        </div>
    );
}
