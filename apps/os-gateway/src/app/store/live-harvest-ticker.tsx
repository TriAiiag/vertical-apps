"use client"

import { useEffect, useState } from "react";
import { Zap, MapPin, Clock, ArrowRight } from "lucide-react";

const LIVE_EVENTS = [
    { id: 1, text: "Farmer Ramesh is harvesting Spinach in Medak — Delivery in 14h", icon: "🌱" },
    { id: 2, text: "New Batch of Natural Tomatoes verified by AI in Kurnool", icon: "🍅" },
    { id: 3, text: "Community Team in Gated Community #4 just unlocked ₹80 Price", icon: "✨" },
    { id: 4, text: "Farmer Jaya started 'Double Gold' capture session for Mangoes", icon: "🥭" }
];

export function LiveHarvestTicker() {
    const [currentIndex, setCurrentIndex] = useState(0);

    useEffect(() => {
        const interval = setInterval(() => {
            setCurrentIndex((prev) => (prev + 1) % LIVE_EVENTS.length);
        }, 5000);
        return () => clearInterval(interval);
    }, []);

    return (
        <div className="w-full bg-emerald-500/10 border-y border-emerald-500/20 py-2 relative overflow-hidden group">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="relative">
                        <Zap size={14} className="text-emerald-500 fill-emerald-500" />
                        <div className="absolute inset-0 bg-emerald-500 blur-sm opacity-50 animate-pulse" />
                    </div>

                    {/* Event Content with Slide Animation */}
                    <div className="h-5 overflow-hidden">
                        <div
                            className="transition-transform duration-700 ease-in-out"
                            style={{ transform: `translateY(-${currentIndex * 20}px)` }}
                        >
                            {LIVE_EVENTS.map((event) => (
                                <div key={event.id} className="h-5 flex items-center gap-2 overflow-hidden">
                                    <span className="text-[10px] sm:text-xs font-bold text-white whitespace-nowrap">
                                        <span className="mr-2">{event.icon}</span>
                                        {event.text}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="hidden sm:flex items-center gap-4">
                    <div className="flex items-center gap-1 text-[10px] font-black text-emerald-500 uppercase tracking-widest">
                        <MapPin size={10} /> Live Farm Pulse
                    </div>
                    <button className="flex items-center gap-1 text-[10px] font-bold text-white/50 hover:text-white transition-colors group/btn">
                        View All <ArrowRight size={10} className="group-hover/btn:translate-x-1 transition-transform" />
                    </button>
                </div>
            </div>

            {/* Scrolling Background Gradient (Subtle Highlight) */}
            <div className="absolute inset-y-0 left-0 w-32 bg-gradient-to-r from-[#0a0a0a] to-transparent z-10" />
            <div className="absolute inset-y-0 right-0 w-32 bg-gradient-to-l from-[#0a0a0a] to-transparent z-10" />
        </div>
    );
}
