'use client';

import React from 'react';
import { Leaf, Clock, MapPin, ShieldAlert, Sparkles, Sprout } from 'lucide-react';

/**
 * PHASE 4.11: SOVEREIGN LIFECYCLE LOG (The Customer View)
 * 
 * Objective: Prove the Purity. Shows the customer the "Time-Machine" of their
 * specific 1-meter Micro-Zone, detailing every AI scan, pest detected, and soil healed.
 * Replaces the "Phantom Disease" trust gap.
 */

interface TemporalEvent {
    date: string;
    type: 'SCAN_CLEAN' | 'SCAR_DETECTED' | 'SOIL_HEALED' | 'PEST_DEFENSE';
    description: string;
    aiConfidence: number;
}

export default function SovereignLifecycleLog({ zoneId = 'Z-45', cropName = 'Heirloom Spinach' }) {
    // Mocking the temporal history of a specific micro-zone
    const history: TemporalEvent[] = [
        {
            date: 'Day 12: vegetative',
            type: 'PEST_DEFENSE',
            description: 'AI Watchman detected Ladybugs. 0 intervention required. Natural defense active.',
            aiConfidence: 0.98
        },
        {
            date: 'Day 28: rapid growth',
            type: 'SCAR_DETECTED',
            description: 'Botanist model aligned old leaf scar. 0% growth. No spray required.',
            aiConfidence: 0.99
        },
        {
            date: 'Day 35: pre-harvest',
            type: 'SOIL_HEALED',
            description: 'Soil moisture dropped 5%. Added Jeevamrutham to recharge fungal network.',
            aiConfidence: 0.96
        },
        {
            date: 'Day 45: harvest',
            type: 'SCAN_CLEAN',
            description: 'Final Sovereign Audit. 0 chemical residue. Supreme Vitality confirmed.',
            aiConfidence: 1.0
        }
    ];

    return (
        <div className="bg-white rounded-2xl shadow-sm border border-emerald-100 overflow-hidden mb-6">
            {/* Header: Proof of Purity */}
            <div className="bg-emerald-50/50 p-4 border-b border-emerald-100 flex items-center justify-between">
                <div>
                    <h3 className="flex items-center text-sm font-bold text-emerald-900 gap-2 uppercase tracking-wide">
                        <Clock className="w-4 h-4 text-emerald-600" />
                        Sovereign Lifecycle Log
                    </h3>
                    <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> Micro-Zone: {zoneId} • {cropName}
                    </p>
                </div>
                <div className="bg-white px-3 py-1 rounded-full border border-emerald-200">
                    <span className="text-[10px] uppercase font-bold text-emerald-800 flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-amber-500" />
                        Time-Tested Purity
                    </span>
                </div>
            </div>

            {/* The Timeline */}
            <div className="p-5">
                <p className="text-xs text-slate-500 mb-4 font-mono">
                    This timeline is cryptographically linked to the specific 1-meter GPS grid where your food was grown.
                </p>

                <div className="relative border-l-2 border-emerald-100 ml-3 space-y-6">
                    {history.map((event, idx) => (
                        <div key={idx} className="relative pl-6">
                            {/* Timeline Node Symbol */}
                            <div className="absolute -left-[9px] top-1">
                                {event.type === 'SCAN_CLEAN' && <div className="w-4 h-4 rounded-full bg-emerald-500 border-2 border-white shadow-sm" />}
                                {event.type === 'SCAR_DETECTED' && <ShieldAlert className="w-5 h-5 text-indigo-500 bg-white rounded-full relative -left-[2px]" />}
                                {event.type === 'SOIL_HEALED' && <Sprout className="w-5 h-5 text-amber-600 bg-white rounded-full relative -left-[2px]" />}
                                {event.type === 'PEST_DEFENSE' && <Leaf className="w-5 h-5 text-teal-500 bg-white rounded-full relative -left-[2px]" />}
                            </div>

                            {/* Event Details */}
                            <div>
                                <span className="text-xs font-bold text-slate-400 uppercase">{event.date}</span>
                                <p className="text-sm font-medium text-slate-800 mt-1">{event.description}</p>
                                <p className="text-xs text-emerald-600 mt-1 font-mono">
                                    ↳ Verified by AI Council ({Math.round(event.aiConfidence * 100)}% Conf)
                                </p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Footer Assurance */}
            <div className="bg-slate-50 p-3 text-center border-t border-slate-100">
                <p className="text-xs text-slate-500">
                    Sovereign Intelligence ensures we never spray chemicals to treat an old scar.
                </p>
            </div>
        </div>
    );
}
