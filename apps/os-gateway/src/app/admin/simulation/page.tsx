'use client';

import { useState, useEffect, useRef } from "react";
import { ArrowLeft, Play, Pause, RotateCcw, Activity, Droplets, Shield, MapPin, Zap, Flame, Thermometer, Info, X, Globe, User, Phone, CheckCircle, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { toast } from "react-hot-toast";

interface PlotAgent {
    id: string;
    farmerId: string;
    name: string;
    farmerName: string;
    phone: string;
    language: string;
    region: string;
    crop: string;
    health: number;
    moisture: number;
    pest: number;
    temp: number;
    humidity: number;
    status: 'Optimal' | 'Threatened' | 'Recovering';
    lastScouted: string | null;
}

interface AdvisoryLog {
    id: string;
    timestamp: string;
    farmerName: string;
    region: string;
    crop: string;
    disease: string;
    affectedArea: number;
    immediateAdvice: string;
    longtermAdvice: string;
    agentId: string;
}

interface SimState {
    day: number;
    isBlackSwanActive: boolean;
    systemResilience: number;
    averageCustomerSatisfaction: number;
    farmers: PlotAgent[];
    logs: AdvisoryLog[];
}

export default function SiliconVillageSimulation() {
    const [state, setState] = useState<SimState | null>(null);
    const [mode, setMode] = useState<'live' | 'timelapse'>('live');
    const [activeRegion, setActiveRegion] = useState<string>('All');
    const [selectedPlot, setSelectedPlot] = useState<PlotAgent | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [speedMs, setSpeedMs] = useState(2000); // Ticks every 2 seconds by default in time-lapse
    const [isLoading, setIsLoading] = useState(false);
    const [isResetting, setIsResetting] = useState(false);

    // Asus TUF thermal simulation state
    const [thermalIntensity, setThermalIntensity] = useState(0.35);
    const [isThrottling, setIsThrottling] = useState(false);

    const intervalRef = useRef<NodeJS.Timeout | null>(null);

    // 1. Fetch simulation telemetry state from database
    const fetchState = async () => {
        try {
            const res = await fetch('/api/admin/simulation/state');
            const data = await res.json();
            if (data.success) {
                setState(data.state);
                // Dynamically update Asus TUF thermal metrics based on activity
                if (isPlaying) {
                    setThermalIntensity(0.65 + Math.random() * 0.15);
                    setIsThrottling(Math.random() > 0.85);
                } else {
                    setThermalIntensity(0.28 + Math.random() * 0.08);
                    setIsThrottling(false);
                }
            }
        } catch (e) {
            console.error("Failed to load simulation state:", e);
        }
    };

    // Load initial state on mount and keep polling if Live Telemetry is selected
    useEffect(() => {
        fetchState();
        const pollInterval = setInterval(() => {
            if (mode === 'live') {
                fetchState();
            }
        }, 8000); // Poll live database state every 8s

        return () => clearInterval(pollInterval);
    }, [mode]);

    // 2. Accelerated Time-Lapse loop using backend trigger API
    useEffect(() => {
        if (!isPlaying || mode !== 'timelapse') {
            if (intervalRef.current) clearInterval(intervalRef.current);
            return;
        }

        const runTick = async () => {
            setIsLoading(true);
            try {
                const res = await fetch('/api/cron/simulate-tick');
                const data = await res.json();
                if (data.success) {
                    await fetchState(); // Reload the updated DB state
                }
            } catch (e) {
                console.error("Failed to execute simulation tick:", e);
            } finally {
                setIsLoading(false);
            }
        };

        intervalRef.current = setInterval(runTick, speedMs);
        return () => {
            if (intervalRef.current) clearInterval(intervalRef.current);
        };
    }, [isPlaying, mode, speedMs]);

    // Handle Reset
    const handleReset = async () => {
        if (!confirm("Are you sure you want to reset the Digital Twin? This will wipe advisory history and restore all 30 plots to 100% optimal health on Day 1.")) return;
        setIsResetting(true);
        setIsPlaying(false);
        try {
            const res = await fetch('/api/admin/simulation/reset', { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                toast.success(data.message);
                await fetchState();
            }
        } catch (e) {
            console.error("Reset failed:", e);
            toast.error("Failed to reset digital twin simulation");
        } finally {
            setIsResetting(false);
        }
    };

    // Trigger Black Swan
    const handleTriggerBlackSwan = async () => {
        setIsLoading(true);
        try {
            const res = await fetch('/api/cron/simulate-tick?blackSwan=true');
            const data = await res.json();
            if (data.success) {
                toast.success("🚨 Black Swan Locust/Drought event successfully triggered on backend!");
                await fetchState();
            }
        } catch (e) {
            console.error("Trigger black Swan failed:", e);
            toast.error("Failed to trigger black swan event");
        } finally {
            setIsLoading(false);
        }
    };

    if (!state) {
        return (
            <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center text-neutral-400 gap-4">
                <Activity size={32} className="animate-spin text-indigo-500" />
                <span className="text-sm font-semibold uppercase tracking-widest font-sans animate-pulse">Initializing Living Digital Twin...</span>
            </div>
        );
    }

    // Filter plots based on active tab
    const filteredPlots = state.farmers.filter(plot => {
        if (activeRegion === 'All') return true;
        if (activeRegion === 'AP') return plot.region === 'Andhra Pradesh';
        if (activeRegion === 'MH') return plot.region === 'Maharashtra';
        if (activeRegion === 'PB') return plot.region === 'Punjab';
        return true;
    });

    const langBadge = (code: string) => {
        const mapping: Record<string, string> = { te: 'Telugu', mr: 'Marathi', pa: 'Punjabi', en: 'English' };
        return mapping[code] || code;
    };

    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-neutral-50 pb-24 relative overflow-hidden">
            {/* Dark/Neon Gradients & Black Swan Warning Pulsing Overlay */}
            {state.isBlackSwanActive && (
                <div className="absolute inset-0 bg-red-950/10 pointer-events-none animate-pulse z-0" />
            )}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-950/15 via-neutral-950 to-neutral-950 pointer-events-none z-0" />

            {/* Header */}
            <div className="sticky top-0 w-full bg-neutral-950/90 border-b border-white/10 backdrop-blur-2xl py-4 px-6 sm:px-8 flex justify-between items-center z-50">
                <Link href="/admin" className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group">
                    <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="text-xs font-semibold tracking-widest uppercase">Admin Hub</span>
                </Link>
                <div className="flex flex-col items-center">
                    <span className="text-lg font-black text-white flex items-center gap-2 tracking-tighter">
                        <Activity size={18} className="text-indigo-400" />
                        Living Digital Twin <span className="text-neutral-500 font-medium">Control Plane</span>
                    </span>
                    <span className="text-[10px] text-indigo-400 font-black uppercase tracking-widest">Phase 8: Multi-Region Telemetry Engine</span>
                </div>
                <div className="w-24"></div>
            </div>

            <main className="z-10 max-w-7xl mx-auto flex flex-col gap-6 mt-6 px-6 relative">

                {/* HUD Panel: Configuration, Control, Resilience */}
                <div className="bg-black border border-white/10 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-6 relative shadow-2xl">
                    <div className="flex items-center flex-wrap gap-8">
                        {/* Clock Info */}
                        <div className="flex flex-col">
                            <span className="text-[10px] text-neutral-500 uppercase font-black tracking-widest">Seasonal Cycle Clock</span>
                            <span className="text-3xl font-black text-white font-mono flex items-center gap-2">
                                Day {state.day} <span className="text-neutral-600">/ 365</span>
                            </span>
                        </div>

                        <div className="hidden md:block h-12 w-px bg-white/10"></div>

                        {/* Dual-Mode Toggle */}
                        <div className="flex flex-col gap-1.5">
                            <span className="text-[10px] text-neutral-500 uppercase font-black tracking-widest">Operational Mode</span>
                            <div className="flex bg-neutral-900 border border-white/5 p-1 rounded-xl">
                                <button
                                    onClick={() => { setMode('live'); setIsPlaying(false); }}
                                    className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-colors ${mode === 'live' ? 'bg-indigo-600 text-white shadow-md' : 'text-neutral-400 hover:text-white'}`}
                                >
                                    Live Telemetry
                                </button>
                                <button
                                    onClick={() => setMode('timelapse')}
                                    className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-colors ${mode === 'timelapse' ? 'bg-indigo-600 text-white shadow-md' : 'text-neutral-400 hover:text-white'}`}
                                >
                                    Time-Lapse Clock
                                </button>
                            </div>
                        </div>

                        {/* Acceleration Control */}
                        {mode === 'timelapse' && (
                            <div className="flex items-center gap-4">
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => setIsPlaying(!isPlaying)}
                                        className={`px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-all ${isPlaying ? 'bg-amber-600/20 text-amber-400 border border-amber-500/30' : 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.3)]'}`}
                                    >
                                        {isPlaying ? <><Pause size={16} /> Pause Sim</> : <><Play size={16} /> Start Clock</>}
                                    </button>
                                    <button
                                        onClick={handleReset}
                                        disabled={isResetting}
                                        className="px-4 py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-neutral-400 transition-colors"
                                        title="Reset simulation to Day 1"
                                    >
                                        <RotateCcw size={16} className={isResetting ? "animate-spin" : ""} />
                                    </button>
                                </div>
                                <div className="flex items-center gap-2 bg-neutral-900 px-3 py-2 rounded-xl border border-white/5">
                                    <span className="text-[10px] text-neutral-500 uppercase tracking-widest font-black">Speed:</span>
                                    <button onClick={() => setSpeedMs(4000)} className={`px-2 py-0.5 text-[10px] font-bold rounded ${speedMs === 4000 ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' : 'text-neutral-500'}`}>1x</button>
                                    <button onClick={() => setSpeedMs(2000)} className={`px-2 py-0.5 text-[10px] font-bold rounded ${speedMs === 2000 ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' : 'text-neutral-500'}`}>5x</button>
                                    <button onClick={() => setSpeedMs(800)} className={`px-2 py-0.5 text-[10px] font-bold rounded ${speedMs === 800 ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' : 'text-neutral-500'}`}>MAX</button>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Resilience & Satisfaction Dashboard Stats */}
                    <div className="flex flex-wrap items-center gap-6">
                        {/* Asus TUF server thermals */}
                        <div className="flex items-center gap-3 px-4 py-2 bg-neutral-900 border border-white/5 rounded-2xl">
                            <Thermometer size={14} className={isThrottling ? 'text-red-500 animate-pulse' : 'text-neutral-400'} />
                            <div className="flex flex-col">
                                <span className="text-[9px] text-neutral-600 uppercase font-black tracking-widest font-mono">ASUS Server Thermals</span>
                                <div className="flex items-center gap-2">
                                    <div className="w-16 bg-black h-1 rounded-full overflow-hidden">
                                        <div
                                            className={`h-full transition-all duration-500 ${isThrottling ? 'bg-red-500' : 'bg-indigo-500'}`}
                                            style={{ width: `${thermalIntensity * 100}%` }}
                                        />
                                    </div>
                                    <span className="text-[10px] font-mono text-neutral-400">{Math.round(thermalIntensity * 100)}°C</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-col items-end">
                            <span className="text-[10px] text-neutral-500 uppercase font-black tracking-widest">Global Resilience</span>
                            <span className={`text-2xl font-black ${state.systemResilience > 80 ? 'text-emerald-400' : state.systemResilience > 50 ? 'text-amber-400' : 'text-red-400'}`}>
                                {state.systemResilience}%
                            </span>
                        </div>
                        <div className="flex flex-col items-end">
                            <span className="text-[10px] text-neutral-500 uppercase font-black tracking-widest">Buyer Satisfaction</span>
                            <span className={`text-2xl font-black ${state.averageCustomerSatisfaction > 80 ? 'text-blue-400' : 'text-red-400'}`}>
                                {state.averageCustomerSatisfaction}%
                            </span>
                        </div>
                    </div>
                </div>

                {/* Black Swan protocol Active warning banner */}
                {state.isBlackSwanActive && (
                    <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-center justify-between animate-pulse">
                        <div className="flex items-center gap-3">
                            <Flame size={22} className="text-red-500 animate-bounce" />
                            <div>
                                <h3 className="text-red-400 font-bold uppercase tracking-widest text-xs">Black Swan Locust Protocol Engaged</h3>
                                <p className="text-red-300/70 text-xs">Simulating intense crop plague and regional multi-state heat stress. Deep learning pathology RAG filters triggered.</p>
                            </div>
                        </div>
                    </div>
                )}

                {/* Main Content Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                    
                    {/* Plots Grid */}
                    <div className="lg:col-span-2 bg-white/[0.01] border border-white/5 rounded-3xl p-6 shadow-2xl">
                        
                        {/* Region Selector Tabs */}
                        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                            <h2 className="text-lg font-black text-white tracking-tight flex items-center gap-2">
                                <Globe size={18} className="text-indigo-400" />
                                Multi-Region Sovereign Plots ({filteredPlots.length})
                            </h2>
                            <div className="flex bg-neutral-900 border border-white/5 p-1 rounded-xl">
                                <button onClick={() => setActiveRegion('All')} className={`px-3 py-1.5 text-[10px] font-black uppercase rounded-lg tracking-wider transition-colors ${activeRegion === 'All' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>All India</button>
                                <button onClick={() => setActiveRegion('AP')} className={`px-3 py-1.5 text-[10px] font-black uppercase rounded-lg tracking-wider transition-colors ${activeRegion === 'AP' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>Andhra</button>
                                <button onClick={() => setActiveRegion('MH')} className={`px-3 py-1.5 text-[10px] font-black uppercase rounded-lg tracking-wider transition-colors ${activeRegion === 'MH' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>Maharashtra</button>
                                <button onClick={() => setActiveRegion('PB')} className={`px-3 py-1.5 text-[10px] font-black uppercase rounded-lg tracking-wider transition-colors ${activeRegion === 'PB' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>Punjab</button>
                            </div>
                        </div>

                        {/* 30 Plots Grid */}
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                            {filteredPlots.map((plot) => (
                                <div
                                    key={plot.id}
                                    onClick={() => setSelectedPlot(plot)}
                                    className={`group cursor-pointer p-4 rounded-2xl border transition-all hover:scale-[1.02] active:scale-[0.98] ${plot.status === 'Optimal' ? 'bg-emerald-950/10 border-emerald-900/30 hover:border-emerald-500/50 hover:bg-emerald-950/20' :
                                        plot.status === 'Threatened' ? 'bg-red-950/15 border-red-900/50 hover:border-red-500/80 hover:bg-red-950/25 animate-pulse' :
                                            'bg-amber-950/10 border-amber-900/30 hover:border-amber-500/50 hover:bg-amber-950/20'
                                        }`}
                                >
                                    <div className="flex justify-between items-center mb-2">
                                        <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-widest">{plot.region.split(' ')[0]}</span>
                                        <span className={`px-2 py-0.5 text-[8px] font-black uppercase tracking-wider rounded ${plot.status === 'Optimal' ? 'bg-emerald-500/10 text-emerald-400' :
                                            plot.status === 'Threatened' ? 'bg-red-500/15 text-red-400' :
                                                'bg-amber-500/15 text-amber-400'
                                            }`}>
                                            {plot.status}
                                        </span>
                                    </div>
                                    <div className="text-sm font-black text-white group-hover:text-indigo-300 transition-colors">{plot.crop}</div>
                                    <div className="text-[10px] text-neutral-400 truncate font-semibold mb-3">{plot.name}</div>

                                    {/* Sensors Summary */}
                                    <div className="space-y-2 mt-2">
                                        <div>
                                            <div className="flex justify-between text-[8px] uppercase tracking-widest font-black text-neutral-500 mb-1">
                                                <span>Soil Moisture</span>
                                                <span className={plot.moisture > 40 ? 'text-emerald-400' : 'text-red-400'}>{plot.moisture}%</span>
                                            </div>
                                            <div className="w-full bg-neutral-900 rounded-full h-1 overflow-hidden">
                                                <div className={`h-full transition-all duration-500 ${plot.moisture > 40 ? 'bg-emerald-500' : 'bg-red-500'}`} style={{ width: `${plot.moisture}%` }}></div>
                                            </div>
                                        </div>
                                        <div>
                                            <div className="flex justify-between text-[8px] uppercase tracking-widest font-black text-neutral-500 mb-1">
                                                <span>Pest level</span>
                                                <span className={plot.pest > 30 ? 'text-red-400' : 'text-neutral-400'}>{plot.pest}%</span>
                                            </div>
                                            <div className="w-full bg-neutral-900 rounded-full h-1 overflow-hidden">
                                                <div className={`h-full transition-all duration-500 ${plot.pest > 30 ? 'bg-red-500' : 'bg-indigo-500'}`} style={{ width: `${plot.pest}%` }}></div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Extra Administrative controls */}
                        <div className="mt-8 flex justify-between items-center bg-neutral-950 p-4 border border-white/5 rounded-2xl">
                            <div className="flex items-center gap-2 text-neutral-500 text-xs font-semibold">
                                <Info size={14} className="text-indigo-400" />
                                <span>Click any agricultural plot to access live environmental telemetry and AI agronomist logs.</span>
                            </div>
                            <button
                                onClick={handleTriggerBlackSwan}
                                disabled={isLoading}
                                className="px-4 py-2 border border-red-500/20 bg-red-950/20 text-red-400 rounded-xl hover:bg-red-900/30 text-xs font-black uppercase tracking-widest transition-colors"
                            >
                                Trigger Black Swan Plague
                            </button>
                        </div>
                    </div>

                    {/* Live Multilingual AI Matrix Logs */}
                    <div className="bg-black/40 border border-white/5 rounded-3xl p-6 shadow-2xl flex flex-col h-[650px] relative">
                        <h2 className="text-base font-black text-white tracking-tight mb-4 flex items-center gap-2">
                            <Zap className="text-indigo-400" size={16} />
                            Live AI RAG Pathology Feed
                        </h2>
                        
                        <div className="flex-1 overflow-y-auto space-y-4 pr-1 scrollbar-thin scrollbar-thumb-white/10">
                            {state.logs.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-neutral-600 gap-2">
                                    <Shield size={24} />
                                    <span className="text-xs font-semibold uppercase tracking-wider">No active threats detected.</span>
                                </div>
                            ) : (
                                state.logs.map((log) => (
                                    <div key={log.id} className="p-4 bg-neutral-900/60 border border-white/5 rounded-2xl space-y-2.5 shadow-md">
                                        <div className="flex justify-between items-center">
                                            <span className="text-[10px] text-indigo-400 font-black font-mono">#{log.agentId || 'AG-OK'}</span>
                                            <span className="text-[9px] text-neutral-500 font-mono">{new Date(log.timestamp).toLocaleTimeString()}</span>
                                        </div>
                                        <div className="flex items-start gap-2.5">
                                            <AlertTriangle size={15} className="text-amber-500 shrink-0 mt-0.5" />
                                            <div>
                                                <h4 className="text-xs font-bold text-white leading-tight">
                                                    {log.farmerName} ({log.region})
                                                </h4>
                                                <p className="text-[10px] text-neutral-400 font-medium">
                                                    Pathological target: <span className="text-amber-400 font-semibold">{log.disease}</span> detected on <span className="text-neutral-200">{log.crop}</span>. Affected area: {log.affectedArea}%.
                                                </p>
                                            </div>
                                        </div>
                                        
                                        <div className="pt-2 border-t border-white/5 space-y-2">
                                            <div className="bg-black/30 p-2.5 rounded-xl border border-white/5">
                                                <span className="text-[8px] uppercase tracking-widest font-black text-indigo-400 block mb-1">తక్షణ ఉపశమనం / उपाय / ਉਪਾਅ (Native Strike)</span>
                                                <p className="text-xs font-medium text-white italic leading-relaxed">
                                                    "{log.immediateAdvice}"
                                                </p>
                                            </div>
                                            <div className="bg-black/10 p-2.5 rounded-xl border border-white/5">
                                                <span className="text-[8px] uppercase tracking-widest font-black text-emerald-400 block mb-1">Ecosystem Shield (Long-Term Strategy)</span>
                                                <p className="text-[11px] text-neutral-300 leading-normal">
                                                    {log.longtermAdvice}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>

                {/* Plot Telemetry Side Drawer/Modal */}
                {selectedPlot && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center p-6 z-[100] animate-fade-in">
                        <div className="bg-neutral-900 border border-white/10 w-full max-w-lg rounded-3xl p-6 relative shadow-2xl flex flex-col gap-6">
                            
                            {/* Modal Close */}
                            <button
                                onClick={() => setSelectedPlot(null)}
                                className="absolute top-4 right-4 text-neutral-400 hover:text-white transition-colors"
                            >
                                <X size={20} />
                            </button>

                            {/* Header */}
                            <div className="flex flex-col gap-1.5">
                                <span className="text-[10px] font-black uppercase text-indigo-400 tracking-widest flex items-center gap-1.5">
                                    <MapPin size={12} />
                                    {selectedPlot.region} Region Plot
                                </span>
                                <h3 className="text-2xl font-black text-white tracking-tighter">{selectedPlot.crop}</h3>
                                <p className="text-xs text-neutral-500 font-semibold">{selectedPlot.name}</p>
                            </div>

                            {/* Profile Details */}
                            <div className="bg-black/30 p-4 border border-white/5 rounded-2xl space-y-2">
                                <h4 className="text-[10px] font-black uppercase tracking-widest text-neutral-500 mb-2">Farmer Profile</h4>
                                <div className="grid grid-cols-2 gap-3 text-xs">
                                    <div className="flex items-center gap-2">
                                        <User size={14} className="text-neutral-500" />
                                        <span className="text-neutral-300 font-semibold">{selectedPlot.farmerName}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Phone size={14} className="text-neutral-500" />
                                        <span className="text-neutral-300 font-semibold">{selectedPlot.phone}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Globe size={14} className="text-neutral-500" />
                                        <span className="text-neutral-300 font-semibold">Language: {langBadge(selectedPlot.language)}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <CheckCircle size={14} className="text-emerald-500" />
                                        <span className="text-neutral-300 font-semibold">Auto-List Active</span>
                                    </div>
                                </div>
                            </div>

                            {/* Telemetry Sensor Dashboard */}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="bg-black/40 p-4 border border-white/5 rounded-2xl flex flex-col">
                                    <span className="text-[9px] uppercase tracking-widest font-black text-neutral-500 block mb-1">Health Index</span>
                                    <span className={`text-2xl font-black ${selectedPlot.health >= 85 ? 'text-emerald-400' : selectedPlot.health >= 70 ? 'text-amber-400' : 'text-red-400'}`}>
                                        {selectedPlot.health}%
                                    </span>
                                </div>
                                <div className="bg-black/40 p-4 border border-white/5 rounded-2xl flex flex-col">
                                    <span className="text-[9px] uppercase tracking-widest font-black text-neutral-500 block mb-1">Soil Moisture</span>
                                    <span className="text-2xl font-black text-blue-400">{selectedPlot.moisture}%</span>
                                </div>
                                <div className="bg-black/40 p-4 border border-white/5 rounded-2xl flex flex-col">
                                    <span className="text-[9px] uppercase tracking-widest font-black text-neutral-500 block mb-1">Pest Array Pressure</span>
                                    <span className="text-2xl font-black text-amber-500">{selectedPlot.pest}%</span>
                                </div>
                                <div className="bg-black/40 p-4 border border-white/5 rounded-2xl flex flex-col">
                                    <span className="text-[9px] uppercase tracking-widest font-black text-neutral-500 block mb-1">Plot Temperature</span>
                                    <span className="text-2xl font-black text-neutral-300">{selectedPlot.temp}°C</span>
                                </div>
                            </div>

                            {/* Plot Status advice summary */}
                            {selectedPlot.status === 'Threatened' ? (
                                <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl flex items-start gap-3">
                                    <AlertTriangle size={18} className="text-red-500 shrink-0 mt-0.5 animate-bounce" />
                                    <div>
                                        <h4 className="text-xs font-black text-red-400 uppercase tracking-widest mb-1">Active Disease Warning</h4>
                                        <p className="text-xs text-red-300/70 leading-relaxed">
                                            The ecosystem balance has broken. The AI Notary has quarantined this plot. Check the Dynamic Agronomy Logs on the right panel to implement remedies in {langBadge(selectedPlot.language)}.
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-2xl flex items-start gap-3">
                                    <CheckCircle size={18} className="text-emerald-500 shrink-0 mt-0.5" />
                                    <div>
                                        <h4 className="text-xs font-black text-emerald-400 uppercase tracking-widest mb-1">Plot Status Optimal</h4>
                                        <p className="text-xs text-emerald-300/70 leading-relaxed">
                                            Telemetry values indicate healthy soil, balanced water saturation, and low insect impact. Organic produce is dynamically promoted to the store catalog.
                                        </p>
                                    </div>
                                </div>
                            )}

                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}
