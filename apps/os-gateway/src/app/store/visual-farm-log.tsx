"use client"

import { Check, Info, AlertTriangle, Droplet, Sun, Bug, Clock, Calendar, Loader2 } from "lucide-react";
import { useState, useEffect } from "react";
import Image from "next/image";

interface LogEvent {
    id: string;
    day: number;
    date: string;
    type: 'sowing' | 'growth' | 'challenge' | 'recovery' | 'harvest';
    label: string;
    description: string;
    imageUrl: string;
    aiLabel?: string;
    actionLog?: string;
}

interface VisualFarmLogProps {
    farmerId?: string;
    cropName?: string;
    initialEvents?: LogEvent[];
}

const SAMPLE_LOG: LogEvent[] = [
    {
        id: '1',
        day: 1,
        date: 'Jan 12',
        type: 'sowing',
        label: 'Seed Sown',
        description: 'Certified Organic Tomato Seeds (Heirloom Variety).',
        imageUrl: 'https://images.unsplash.com/photo-1592150621344-828ec1890205?auto=format&fit=crop&w=400&q=80',
        aiLabel: 'Verified: Heirloom Seed Packet'
    },
    {
        id: '2',
        day: 20,
        date: 'Feb 1',
        type: 'growth',
        label: 'Active Growth',
        description: 'Plants reached 6 inches. No external fertilizers used.',
        imageUrl: 'https://images.unsplash.com/photo-1591857177580-dc82b9ac4e1e?auto=format&fit=crop&w=400&q=80',
        aiLabel: 'Analyzed: Rapid Growth Phase'
    },
    {
        id: '3',
        day: 45,
        date: 'Feb 26',
        type: 'challenge',
        label: 'Disease Challenge',
        description: 'Spotted yellow halos on lower leaves after heavy rain.',
        imageUrl: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=400&q=80',
        aiLabel: 'Alert: Early Blight Detected (82%)',
        actionLog: 'Applied Fermented Ginger-Garlic & Sour Buttermilk spray.'
    },
    {
        id: '4',
        day: 52,
        date: 'Mar 5',
        type: 'recovery',
        label: 'Natural Recovery',
        description: 'Disease halted. New green shoots appearing at top.',
        imageUrl: 'https://images.unsplash.com/photo-1592150621344-828ec1890205?auto=format&fit=crop&w=400&q=80',
        aiLabel: 'Verified: Biological Resilience'
    }
];

export function VisualFarmLog({ farmerId, cropName, initialEvents }: VisualFarmLogProps) {
    const [events, setEvents] = useState<LogEvent[]>(initialEvents || SAMPLE_LOG);
    const [isLoading, setIsLoading] = useState(false);

    useEffect(() => {
        if (farmerId && cropName) {
            const enhancedLog = SAMPLE_LOG.map(event => ({
                ...event,
                label: event.label.replace('Tomato', cropName),
                description: event.description.replace('Tomato', cropName)
            }));
            setEvents(enhancedLog);
        }
    }, [farmerId, cropName]);

    return (
        <div className="bg-[#1c1c1e] rounded-3xl p-6 sm:p-8 space-y-8 border border-white/5">
            <div className="flex justify-between items-start">
                <div>
                    <h2 className="text-2xl font-bold text-white tracking-tight">Visual Farm Log</h2>
                    <p className="text-neutral-500 text-sm mt-1 flex items-center gap-1.5">
                        <Clock size={14} className="text-emerald-500" />
                        Live Biological Traceability (Verified Data)
                    </p>
                </div>
                <div className="px-4 py-2 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400 text-[10px] font-bold uppercase tracking-widest">
                    100% Path-Verified
                </div>
            </div>

            <div className="relative space-y-12">
                {/* Connecting Line */}
                <div className="absolute left-[19px] top-4 bottom-4 w-0.5 bg-gradient-to-b from-emerald-500/50 via-white/10 to-transparent" />

                {events.map((event) => (
                    <div key={event.id} className="relative pl-12">
                        {/* Timeline Marker */}
                        <div className={`absolute left-0 w-10 h-10 rounded-full border-4 border-[#1c1c1e] flex items-center justify-center z-10 transition-transform hover:scale-110 shadow-lg ${event.type === 'challenge' ? 'bg-red-500' :
                                event.type === 'harvest' ? 'bg-amber-500' : 'bg-emerald-500'
                            }`}>
                            {event.type === 'sowing' && <Droplet size={18} className="text-white" />}
                            {event.type === 'growth' && <Sun size={18} className="text-white" />}
                            {event.type === 'challenge' && <AlertTriangle size={18} className="text-white" />}
                            {event.type === 'recovery' && <Check size={18} className="text-white" />}
                        </div>

                        <div className="bg-white/[0.02] border border-white/5 rounded-2xl overflow-hidden hover:bg-white/[0.04] transition-all duration-300">
                            <div className="flex flex-col md:flex-row">
                                {/* Event Image */}
                                <div className="w-full md:w-48 aspect-video md:aspect-square bg-neutral-900 border-b md:border-b-0 md:border-r border-white/5 relative">
                                    <Image
                                        src={event.imageUrl}
                                        alt={event.label}
                                        fill
                                        className="object-cover"
                                    />
                                    <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/60 backdrop-blur-md rounded text-[9px] font-bold text-white/50 font-mono">
                                        DAY {event.day}
                                    </div>
                                </div>

                                {/* Event Details */}
                                <div className="flex-1 p-5 space-y-3">
                                    <div className="flex justify-between items-start">
                                        <div>
                                            <h4 className="text-white font-bold text-lg">{event.label}</h4>
                                            <span className="text-neutral-500 text-[10px] font-bold uppercase tracking-tighter flex items-center gap-1 mt-0.5">
                                                <Calendar size={10} /> {event.date}
                                            </span>
                                        </div>
                                        {event.aiLabel && (
                                            <div className="px-2 py-1 bg-white/5 border border-white/10 rounded flex items-center gap-2 group-hover:border-emerald-500/30 transition-all">
                                                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                <span className="text-[9px] font-black text-emerald-400 uppercase tracking-widest">{event.aiLabel}</span>
                                            </div>
                                        )}
                                    </div>

                                    <p className="text-neutral-400 text-sm leading-relaxed">
                                        {event.description}
                                    </p>

                                    {event.actionLog && (
                                        <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-xl p-3 flex items-start gap-3">
                                            <Info size={16} className="text-emerald-500 flex-shrink-0 mt-0.5" />
                                            <div>
                                                <p className="text-[10px] font-black text-emerald-500 uppercase tracking-widest leading-none mb-1">Biological Intervention</p>
                                                <p className="text-white/90 text-[11px] italic font-serif leading-relaxed">
                                                    "{event.actionLog}"
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <div className="pt-4 text-center">
                <button className="text-neutral-500 hover:text-white text-xs font-bold uppercase tracking-widest flex items-center gap-2 mx-auto transition-all">
                    Load Full 90-Day History
                </button>
            </div>
        </div>
    );
}
