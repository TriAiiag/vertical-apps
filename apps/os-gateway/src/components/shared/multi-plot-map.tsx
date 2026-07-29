'use client';

import { useState, useEffect } from "react";
import { MapPin, ShieldAlert, CheckCircle, HelpCircle, Expand, Info, Navigation, Wind, Users, Camera, Clock, Activity, AlertTriangle, Syringe, Sparkles, Fingerprint } from "lucide-react";
import { signSovereignMedia, C2PASignature } from "@/lib/os/digital-notary";

export interface PlotCoordinate {
    x: number;
    y: number;
}

export interface SovereignPlot {
    id: string;
    name: string;
    status: 'Verified' | 'Audit Required' | 'External Drift Risk' | 'High-Probability Fraud';
    windDirection: 'Upwind' | 'Downwind' | 'Neutral';
    areaAcres: number;
    recommenderName: string;
    polygon: PlotCoordinate[];
}

export interface MosaicTile {
    id: string;
    x: number;
    y: number;
    type: 'Live Mulch' | 'Dry Mulch';
    ndmi: number; // Moisture level
    nitrogenStatus: 'Organic' | 'Synthetic Spike' | 'Optimal';
    healingState: 'HEALTHY' | 'OPPORTUNITY' | 'PLANNED' | 'SECURED';
}

// Mock Data representing an array of fragmented plots
const mockPlots: SovereignPlot[] = [
    {
        id: "PLOT-A",
        name: "North Orchard (Plot A)",
        status: 'Verified',
        windDirection: 'Neutral',
        areaAcres: 2.5,
        recommenderName: "Rajendra Reddy (Jayeone Pioneer)",
        polygon: [{ x: 50, y: 50 }, { x: 200, y: 50 }, { x: 220, y: 150 }, { x: 70, y: 160 }]
    },
    {
        id: "PLOT-B",
        name: "South Vegetable Patch (Plot B)",
        status: 'External Drift Risk', // Downwind Drift
        windDirection: 'Downwind',
        areaAcres: 1.2,
        recommenderName: "Venkat Rao (Master Farmer)",
        polygon: [{ x: 300, y: 180 }, { x: 450, y: 160 }, { x: 480, y: 260 }, { x: 320, y: 280 }]
    },
    {
        id: "PLOT-C",
        name: "Eastern Extension (Plot C)",
        status: 'Audit Required', // Cloud conflict
        windDirection: 'Neutral',
        areaAcres: 0.8,
        recommenderName: "Lakshmi Narayana",
        polygon: [{ x: 50, y: 250 }, { x: 150, y: 260 }, { x: 140, y: 350 }, { x: 40, y: 340 }]
    },
    {
        id: "PLOT-D",
        name: "Western Boundary (Plot D)",
        status: 'High-Probability Fraud', // Upwind chemical hit
        windDirection: 'Upwind',
        areaAcres: 1.5,
        recommenderName: "Srinivas Gowda",
        polygon: [{ x: 300, y: 320 }, { x: 420, y: 310 }, { x: 400, y: 390 }, { x: 280, y: 380 }]
    }
];

// Helper to generate 10x10 mock mosaic tiles for a given bounding box
const generateMosaicTiles = (minX: number, minY: number, maxX: number, maxY: number): MosaicTile[] => {
    const tiles: MosaicTile[] = [];
    let i = 0;
    for (let x = minX; x < maxX; x += 15) { // 15px represents 10m scaled
        for (let y = minY; y < maxY; y += 15) {
            // Randomly assign Live vs Dry mulch rules for UI
            const isLive = Math.random() > 0.4;
            tiles.push({
                id: `T-${x}-${y}`,
                x, y,
                type: isLive ? 'Live Mulch' : 'Dry Mulch',
                ndmi: Math.floor(Math.random() * 40) + 60,
                nitrogenStatus: 'Organic',
                // Introduce a 'OPPORTUNITY' trauma tile artificially for the demo
                healingState: i === 12 ? 'OPPORTUNITY' : 'HEALTHY'
            });
            i++;
        }
    }
    return tiles;
};

import { getSupabaseBrowserClient } from "@/lib/supabase";

export function MultiPlotMap() {
    const [plots, setPlots] = useState<SovereignPlot[]>(mockPlots);
    const [selectedPlot, setSelectedPlot] = useState<SovereignPlot | null>(mockPlots[0]);
    const [activeTiles, setActiveTiles] = useState<MosaicTile[]>([]);
    const [selectedTile, setSelectedTile] = useState<MosaicTile | null>(null);

    // Notary/Healing States
    const [isHashing, setIsHashing] = useState(false);
    const [lastSignature, setLastSignature] = useState<C2PASignature | null>(null);

    // 🌐 Real DB Fetch: Load farm_plots from Supabase
    useEffect(() => {
        async function loadRealPlots() {
            try {
                const supabase = getSupabaseBrowserClient();
                const { data, error } = await supabase
                    .from('farm_plots')
                    .select('*');

                if (error || !data || data.length === 0) return;

                const realPlots: SovereignPlot[] = data.map((plot: any, index: number) => {
                    const statusStr = plot.gps_status === 'traced' ? 'Verified' : 'Audit Required';
                    // Convert lat/lng array to display coordinates x,y
                    const pts = Array.isArray(plot.plot_boundary) ? plot.plot_boundary : [];
                    const canvasPts: PlotCoordinate[] = pts.map((p: any) => ({
                        x: Math.round(50 + (p.lng - 77.5) * 500),
                        y: Math.round(200 - (p.lat - 14.5) * 500),
                    }));

                    return {
                        id: plot.id || `REAL-PLOT-${index}`,
                        name: plot.nickname || `Plot #${index + 1}`,
                        status: statusStr,
                        windDirection: 'Neutral',
                        areaAcres: Number(plot.area_acres) || 1.0,
                        recommenderName: 'Jayeone Sovereign Farm',
                        polygon: canvasPts.length >= 3 ? canvasPts : [
                            { x: 50 + index * 100, y: 50 },
                            { x: 180 + index * 100, y: 50 },
                            { x: 190 + index * 100, y: 150 },
                            { x: 60 + index * 100, y: 160 }
                        ]
                    };
                });

                setPlots(realPlots);
                setSelectedPlot(realPlots[0]);
            } catch (err) {
                console.warn("[MultiPlotMap] Failed to load real farm_plots, keeping fallback:", err);
            }
        }

        loadRealPlots();
    }, []);

    // Agent-Guardian: Calculate the Mosaic Segmentation explicitly so we can mutate the healing state.
    useEffect(() => {
        if (selectedPlot) {
            const minX = Math.min(...selectedPlot.polygon.map(p => p.x));
            const minY = Math.min(...selectedPlot.polygon.map(p => p.y));
            const maxX = Math.max(...selectedPlot.polygon.map(p => p.x));
            const maxY = Math.max(...selectedPlot.polygon.map(p => p.y));
            setActiveTiles(generateMosaicTiles(minX, minY, maxX, maxY));
            setSelectedTile(null);
        } else {
            setActiveTiles([]);
        }
    }, [selectedPlot]);

    const updateTileState = (id: string, newState: MosaicTile['healingState']) => {
        setActiveTiles(prev => prev.map(t => t.id === id ? { ...t, healingState: newState } : t));
        if (selectedTile?.id === id) {
            setSelectedTile(prev => prev ? { ...prev, healingState: newState } : null);
        }
    };

    const handlePhotoUpload = async (tileId: string) => {
        setIsHashing(true);
        // Phase 6.8: Generate offline C2PA Cryptographic Signature
        const signature = await signSovereignMedia("mock_photo_buffer");
        setLastSignature(signature);

        // Simulate 1.5s "Agent Hashing" processing time for UX Trust
        setTimeout(() => {
            setIsHashing(false);
            if (signature.status === 'VALID') {
                updateTileState(tileId, 'SECURED');
            } else {
                updateTileState(tileId, 'OPPORTUNITY');
                console.warn('[MultiPlotMap] Notary failed:', signature.payload.gpsStatus);
            }
        }, 1500);
    };

    // DYNAMIC MAP SCALING & ZOOM
    const calculateBoundingBox = () => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        // The Zoom Pivot: Only calculate the bounding box based on the currently selected plot.
        // Other plots will render if they are nearby, but the view centers perfectly on the selected one.
        const targetPlot = selectedPlot ? [selectedPlot] : mockPlots;
        targetPlot.forEach(plot => {
            plot.polygon.forEach(p => {
                if (p.x < minX) minX = p.x;
                if (p.y < minY) minY = p.y;
                if (p.x > maxX) maxX = p.x;
                if (p.y > maxY) maxY = p.y;
            });
        });
        // Add zoom padding (tighter zoom than before)
        return `${Math.max(0, minX - 60)} ${Math.max(0, minY - 60)} ${(maxX - minX) + 120} ${(maxY - minY) + 120}`;
    };

    const boundingBox = calculateBoundingBox();

    // Helper to generate SVG polygon point string
    const toPointsString = (polygon: PlotCoordinate[]) => polygon.map(p => `${p.x},${p.y}`).join(' ');

    return (
        <div className="w-full bg-neutral-900 border border-white/10 rounded-3xl overflow-hidden flex flex-col md:flex-row">

            {/* The Map rendering disconnected polygons */}
            <div className="flex-1 relative bg-black/50 min-h-[400px] border-b md:border-b-0 md:border-r border-white/10 p-4">
                <div className="absolute top-4 left-4 z-10 flex flex-col gap-2">
                    <h3 className="text-white font-bold text-sm tracking-tight flex items-center gap-2">
                        <MapPin size={16} className="text-blue-400" /> Fragmented Plot View
                    </h3>
                    <select
                        className="bg-black/60 border border-white/10 rounded-md text-xs text-white p-1 outline-none focus:border-emerald-500 max-w-[200px]"
                        value={selectedPlot?.id || ''}
                        onChange={(e) => {
                            const p = plots.find(plot => plot.id === e.target.value);
                            if (p) setSelectedPlot(p);
                        }}
                    >
                        {plots.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                </div>

                <div className="absolute top-4 right-4 z-10 flex items-center justify-center p-2 bg-black/60 rounded-full border border-white/10">
                    <Navigation size={18} className="text-neutral-400 rotate-45" />
                    <span className="text-[10px] font-bold text-neutral-400 ml-2 mr-1">NE WIND</span>
                    <Wind size={14} className="text-blue-400 ml-1" />
                </div>

                <div className="absolute inset-0 flex items-center justify-center p-8">
                    <svg viewBox={boundingBox} className="w-full h-full max-w-md drop-shadow-2xl">
                        {plots.map(plot => {
                            const isSelected = selectedPlot?.id === plot.id;

                            // Determine styles based on Status (Silent Guardian Pivot ensures non-verified is blue/neutral pending state)
                            let fillColor = "rgba(16, 185, 129, 0.2)"; // Emerald
                            let strokeColor = "rgba(16, 185, 129, 0.8)";
                            let bufferColor = "none";
                            let bufferStrokeWidth = "0";

                            if (plot.status === 'External Drift Risk') {
                                fillColor = "rgba(59, 130, 246, 0.1)"; // Soft blue core
                                strokeColor = "rgba(59, 130, 246, 0.5)";
                                bufferColor = "rgba(59, 130, 246, 0.2)"; // Blue dashed buffer
                                bufferStrokeWidth = "16";
                            } else if (plot.status === 'High-Probability Fraud') {
                                fillColor = "rgba(59, 130, 246, 0.1)"; // Soft blue core (Hiding fraud state visually from farmer)
                                strokeColor = "rgba(59, 130, 246, 0.5)";
                            } else if (plot.status === 'Audit Required') {
                                fillColor = "rgba(59, 130, 246, 0.1)"; // Blue
                                strokeColor = "rgba(59, 130, 246, 0.5)";
                            }

                            // Active selection overrides core colors slightly
                            if (isSelected && plot.status === 'Verified') {
                                fillColor = "rgba(16, 185, 129, 0.4)";
                            }

                            return (
                                <g key={plot.id} onClick={() => setSelectedPlot(plot)} className="cursor-pointer transition-all hover:opacity-80">
                                    <clipPath id={`clip-${plot.id}`}>
                                        <polygon points={toPointsString(plot.polygon)} />
                                    </clipPath>

                                    {/* True Offset Buffer */}
                                    <polygon
                                        points={toPointsString(plot.polygon)}
                                        fill="none"
                                        stroke={isSelected && plot.status === 'Verified' ? "rgba(255,255,255,0.2)" : bufferColor}
                                        strokeWidth={isSelected && plot.status === 'Verified' ? "8" : bufferStrokeWidth}
                                        strokeDasharray={plot.status === 'External Drift Risk' ? "8 6" : "none"}
                                        strokeLinejoin="round"
                                        className="transition-all duration-300 pointer-events-none"
                                    />

                                    {/* Core Plot Polygon containing the 10x10 Mosaic Segmentation Layer */}
                                    <g clipPath={`url(#clip-${plot.id})`} className="transition-all duration-300">
                                        <polygon
                                            points={toPointsString(plot.polygon)}
                                            fill={fillColor}
                                        />
                                        {/* Render Mosaic Tiles only if selected for visual fidelity */}
                                        {isSelected && activeTiles.map((tile) => {
                                            let tileFill = tile.type === 'Live Mulch' ? "rgba(16, 185, 129, 0.4)" : "rgba(245, 158, 11, 0.2)";
                                            let tileStroke = "rgba(0,0,0,0.2)";
                                            let tileClass = "hover:opacity-50 transition-all cursor-pointer";

                                            // 🏥 Sovereign Healing State Overlay Overrides
                                            if (tile.healingState === 'OPPORTUNITY') {
                                                tileFill = "rgba(239, 68, 68, 0.6)"; // Amber/Red flash
                                                tileStroke = "rgba(239, 68, 68, 1)";
                                                tileClass += " animate-pulse border-red-500 shadow-lg";
                                            } else if (tile.healingState === 'PLANNED') {
                                                tileFill = "rgba(59, 130, 246, 0.6)"; // Solid Blue
                                                tileStroke = "rgba(59, 130, 246, 1)";
                                            } else if (tile.healingState === 'SECURED') {
                                                tileFill = "rgba(16, 185, 129, 0.8)"; // Solid Green bump
                                                tileStroke = "rgba(16, 185, 129, 1)";
                                            }

                                            return (
                                                <rect
                                                    key={tile.id}
                                                    x={tile.x} y={tile.y} width="15" height="15"
                                                    fill={tileFill}
                                                    stroke={tileStroke}
                                                    strokeWidth={tile.id === selectedTile?.id ? "2" : "1"}
                                                    className={tileClass}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setSelectedTile(tile);
                                                    }}
                                                >
                                                    <title>{`${tile.type} | Healing: ${tile.healingState}`}</title>
                                                </rect>
                                            )
                                        })}
                                    </g>

                                    {/* Core Plot Stroke over the mosaic grid */}
                                    <polygon
                                        points={toPointsString(plot.polygon)}
                                        fill="none"
                                        stroke={strokeColor}
                                        strokeWidth={isSelected ? "3" : "2"}
                                        strokeLinejoin="round"
                                        className="transition-all duration-300 relative z-10 pointer-events-none"
                                    />

                                    {/* Status Icon Indicator at center roughly */}
                                    <circle cx={plot.polygon[0].x + 40} cy={plot.polygon[0].y + 40} r="12" fill="black" stroke={strokeColor} strokeWidth="1" />
                                    <text x={plot.polygon[0].x + 40} y={plot.polygon[0].y + 44} fontSize="12" textAnchor="middle" fill={strokeColor} fontFamily="Arial" fontWeight="bold">
                                        {plot.status === 'Verified' ? '✓' : plot.status === 'Audit Required' ? '?' : '!'}
                                    </text>
                                </g>
                            );
                        })}
                    </svg>
                </div>

                <button className="absolute bottom-4 right-4 p-2 bg-white/10 hover:bg-white/20 rounded-lg text-white transition-colors">
                    <Expand size={16} />
                </button>
            </div>

            {/* Plot Details Sidebar & Healing Drawer */}
            <div className="w-full md:w-80 bg-neutral-900 p-6 flex flex-col gap-6 flex-shrink-0 relative overflow-y-auto">
                <h3 className="text-white font-bold border-b border-white/10 pb-4 flex items-center gap-2">
                    {selectedTile ? (
                        <span className="text-amber-500 flex items-center gap-2">
                            <Syringe size={18} /> Medicine Lab
                        </span>
                    ) : "Sovereign Plot Details"}
                </h3>

                {selectedTile ? (
                    <div className="space-y-6 flex-1 animate-fade-in">
                        <div>
                            <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest mb-1">Tile Area: {selectedTile.x}, {selectedTile.y}</p>
                            <h4 className="text-white font-bold text-lg">10x10m Action Hub</h4>
                        </div>

                        {selectedTile.healingState === 'HEALTHY' && (
                            <div className="bg-white/5 border border-white/10 p-4 rounded-xl">
                                <p className="text-sm font-bold text-emerald-400 flex items-center gap-2"><CheckCircle size={16} /> Soil Battery Optimal</p>
                                <p className="text-xs text-neutral-400 mt-2">Soil Battery charging at peak capacity. Indicator weed species currently forming a stable, non-competitive understory.</p>
                                <button className="mt-4 px-4 py-2 w-full bg-white/5 hover:bg-white/10 rounded-lg text-xs font-bold text-white transition-colors" onClick={() => setSelectedTile(null)}>Back to Plot Overview</button>
                            </div>
                        )}

                        {selectedTile.healingState === 'OPPORTUNITY' && (
                            <div className="bg-gradient-to-br from-red-500/10 to-amber-500/10 border border-red-500/30 p-5 rounded-3xl relative overflow-hidden">
                                <div className="absolute top-0 right-0 p-4 opacity-10"><AlertTriangle size={60} className="text-red-500" /></div>
                                <p className="text-red-400 font-black text-sm flex items-center gap-2 mb-2 uppercase tracking-tight relative z-10"><Activity size={16} /> Resilience Opportunity</p>
                                <p className="text-[10px] text-white/70 font-mono mb-4 relative z-10">Indicator Scan: Opportunity to enhance canopy resilience against blight signals.</p>

                                <div className="bg-black/50 border border-white/5 rounded-xl p-3 mb-4 relative z-10 shadow-inner">
                                    <h5 className="text-[10px] text-amber-400 font-bold uppercase tracking-widest mb-1">Vrikshayurveda Rx</h5>
                                    <p className="text-xs text-white">Sour Buttermilk (5 L) + Water (100 L) foliar spray.</p>
                                </div>

                                <button
                                    onClick={() => updateTileState(selectedTile.id, 'PLANNED')}
                                    className="w-full py-3 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded-xl shadow-[0_0_20px_rgba(220,38,38,0.4)] transition-all relative z-10"
                                >
                                    Record Medicine Prep (10s Clip)
                                </button>
                                <button className="mt-3 w-full py-2 text-[10px] font-bold text-neutral-400 hover:text-white uppercase tracking-widest relative z-10" onClick={() => setSelectedTile(null)}>Ignore Alert</button>
                            </div>
                        )}

                        {selectedTile.healingState === 'PLANNED' && (
                            <div className="bg-blue-500/10 border border-blue-500/30 p-5 rounded-3xl relative overflow-hidden">
                                <div className="absolute top-0 right-0 p-4 opacity-10"><Clock size={60} className="text-blue-500" /></div>
                                <p className="text-blue-400 font-black text-sm flex items-center gap-2 mb-1 uppercase tracking-tight relative z-10"><Clock size={16} /> Fermentation Lock</p>
                                <p className="text-[10px] text-blue-300 mb-4 relative z-10">Sour Buttermilk curing. 24h Mandatory waiting period active.</p>

                                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3 mb-4 relative z-10">
                                    <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-1 flex items-center gap-1"><Sparkles size={10} /> Profit Delta</p>
                                    <p className="text-xs text-white">Current Batch: <strong>Heritage Daily</strong>. Upload 1 Recovery Photo to upgrade to <strong>Supreme Pulse (+30% Price)</strong>.</p>
                                </div>

                                <button
                                    onClick={() => handlePhotoUpload(selectedTile.id)}
                                    disabled={isHashing}
                                    className={`w-full py-3 text-white font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2 relative z-10 ${isHashing ? 'bg-blue-800 cursor-not-allowed opacity-80' : 'bg-blue-600 hover:bg-blue-500 shadow-[0_0_20px_rgba(37,99,235,0.4)]'
                                        }`}
                                >
                                    {isHashing ? (
                                        <>
                                            <Fingerprint size={16} className="animate-pulse" />
                                            Verifying Cryptographic Anchor...
                                        </>
                                    ) : (
                                        <>
                                            <Camera size={16} /> Upload 1-Photo Proof
                                        </>
                                    )}
                                </button>
                                <button className="mt-3 w-full py-2 text-[10px] font-bold text-neutral-400 hover:text-white uppercase tracking-widest relative z-10" onClick={() => setSelectedTile(null)}>Close Drawer</button>
                            </div>
                        )}

                        {selectedTile.healingState === 'SECURED' && (
                            <div className="bg-emerald-500/10 border border-emerald-500/30 p-5 rounded-3xl relative overflow-hidden flex flex-col items-center text-center">
                                <div className="absolute top-0 right-0 p-4 opacity-10"><CheckCircle size={60} className="text-emerald-500" /></div>

                                <div className="w-12 h-12 bg-emerald-500/20 rounded-full flex items-center justify-center mb-3 relative z-10">
                                    <CheckCircle size={24} className="text-emerald-400" />
                                </div>
                                <p className="text-emerald-400 font-black text-sm uppercase tracking-tight relative z-10 mb-1">Opportunity Secured</p>
                                <p className="text-[10px] text-white/70 mb-4 relative z-10 leading-relaxed">
                                    Agent Matrix confirmed biological success. Soil Health Battery charged. Legacy Secured via <strong>C2PA Cryptographic Hash</strong>.
                                </p>

                                {lastSignature?.status === 'NOTARY_FAILED' && (
                                    <div className="w-full bg-red-900/30 border border-red-500/30 rounded-xl p-3 mb-4">
                                        <p className="text-red-400 text-xs font-mono">
                                            ⚠ GPS required: {lastSignature.payload.gpsStatus === 'DENIED'
                                                ? 'Permission denied. Please allow location access.'
                                                : lastSignature.payload.gpsStatus === 'TIMED_OUT'
                                                ? 'GPS timed out. Try again outdoors.'
                                                : 'GPS unavailable. Check device settings.'}
                                        </p>
                                    </div>
                                )}

                                {lastSignature?.status === 'VALID' && (
                                    <div className="w-full bg-black/50 border border-white/5 rounded-xl p-3 mb-4 relative z-10 text-left">
                                        <p className="text-[9px] text-neutral-500 font-mono uppercase mb-1">C2PA Signature Anchor</p>
                                        <p className="text-[10px] text-emerald-500 font-mono truncate">{lastSignature.hmacSignature}</p>
                                        <div className="flex justify-between items-center mt-2 border-t border-white/5 pt-2">
                                            <span className="text-[9px] text-neutral-400">UID: {lastSignature.payload.deviceUID.substring(0, 8)}...</span>
                                            <span className="text-[9px] text-neutral-400">{new Date(lastSignature.payload.timestamp).toLocaleTimeString()}</span>
                                        </div>
                                    </div>
                                )}

                                <div className="w-full bg-emerald-500 text-black px-4 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest relative z-10 shadow-[0_0_15px_rgba(16,185,129,0.3)]">
                                    Upgrade Confirmed: Supreme Pulse
                                </div>
                                <button className="mt-4 text-[10px] font-bold text-neutral-400 hover:text-white uppercase underline underline-offset-4 relative z-10" onClick={() => setSelectedTile(null)}>Return to Farm Map</button>
                            </div>
                        )}

                    </div>
                ) : selectedPlot ? (
                    <div className="space-y-6 flex-1 animate-fade-in">

                        {/* Status Blocks based on Logic Hooks */}
                        {selectedPlot.status === 'Verified' && (
                            <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 relative overflow-hidden">
                                <p className="text-emerald-400 font-bold text-sm flex items-center gap-2 mb-2 relative z-10">
                                    <CheckCircle size={16} /> Pre-Trusted Sovereign
                                </p>
                                <p className="text-emerald-500/80 text-[10px] font-bold uppercase tracking-widest mb-2 flex items-center gap-1.5 relative z-10">
                                    <Users size={12} /> Verified by {selectedPlot.recommenderName}
                                </p>
                                <p className="text-emerald-500/70 text-xs leading-relaxed relative z-10 border-t border-emerald-500/20 pt-2">
                                    10x10 Mosaic segmentation confirms multi-mulch signatures. Single-Point Honor intact.
                                </p>
                            </div>
                        )}

                        {selectedPlot.status === 'External Drift Risk' && (
                            <div className="bg-white/5 border border-white/10 rounded-xl p-4">
                                <p className="text-blue-400 font-bold text-sm flex items-center gap-2 mb-2">
                                    <HelpCircle size={16} /> Verification Pending
                                </p>
                                <p className="text-neutral-400 text-xs leading-relaxed mb-3">
                                    We noticed a variation on the perimeter. The system has silently notified <strong>{selectedPlot.recommenderName}</strong> to review the anomaly. No action needed from you.
                                </p>
                            </div>
                        )}

                        {selectedPlot.status === 'High-Probability Fraud' && (
                            <div className="bg-white/5 border border-white/10 rounded-xl p-4">
                                <p className="text-blue-400 font-bold text-sm flex items-center gap-2 mb-2">
                                    <HelpCircle size={16} /> Data Verification Discrepancy
                                </p>
                                <p className="text-neutral-400 text-xs leading-relaxed mb-3">
                                    Our satellite scans flagged an anomaly inside your 10x10m segmentation grid.
                                </p>
                                <div className="bg-black/40 border border-white/10 rounded p-3 text-xs text-neutral-400">
                                    Only <strong>{selectedPlot.recommenderName}</strong> has been notified. They possess override authority to clear this flag if deemed a false-positive.
                                </div>
                            </div>
                        )}

                        {selectedPlot.status === 'Audit Required' && (
                            <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4">
                                <p className="text-blue-400 font-bold text-sm flex items-center gap-2 mb-2">
                                    <Users size={16} /> Guardian Clearance Awaiting
                                </p>
                                <p className="text-neutral-400 text-xs leading-relaxed mb-3">
                                    Historical mosaic mapping is obscured by clouds. Under our Pure Trust Model, only <strong>{selectedPlot.recommenderName}</strong> needs to vouch for this plot history to bypass the block.
                                </p>
                                <div className="bg-black/40 border border-blue-500/20 rounded p-3">
                                    <div className="flex justify-between items-center text-[10px] uppercase font-bold text-blue-300">
                                        <span>Status:</span>
                                        <span className="text-white bg-blue-500/30 px-2 py-0.5 rounded animate-pulse">Awaiting Guardian</span>
                                    </div>
                                </div>
                            </div>
                        )}

                    </div>
                ) : (
                    <div className="flex-1 flex items-center justify-center text-neutral-500 text-sm italic">
                        Select a plot to view intelligence.
                    </div>
                )}
            </div>

        </div>
    );
}
