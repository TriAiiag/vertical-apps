'use client';

import { MapPin, Info, Leaf } from "lucide-react";

interface MiniMosaicMapProps {
    tileData: {
        x: number;
        y: number;
        type: 'Live Mulch' | 'Dry Mulch';
        ndmi: number;
        nitrogenStatus: string;
        timestamp: string;
    };
    farmerName: string;
}

export function MiniMosaicMap({ tileData, farmerName }: MiniMosaicMapProps) {
    // Generate a very tight bounding box to simulate a "Zoom" onto the specific 10x10m tile
    const padding = 20;
    const viewBox = `${tileData.x - padding} ${tileData.y - padding} ${15 + padding * 2} ${15 + padding * 2}`;

    return (
        <div className="w-full bg-black/60 rounded-xl border border-white/10 overflow-hidden flex flex-col mt-3 mb-1 shadow-inner relative group">
            <div className="flex justify-between items-center bg-black/40 px-3 py-2 border-b border-white/5">
                <span className="text-[10px] font-bold text-white uppercase tracking-widest flex items-center gap-1.5">
                    <MapPin size={12} className="text-emerald-500" />
                    Exact 10x10m Harvest Tile
                </span>
                <span className="text-[9px] text-neutral-400 font-mono">{tileData.timestamp}</span>
            </div>

            <div className="relative h-32 w-full flex items-center justify-center bg-neutral-900 overflow-hidden">
                <svg viewBox={viewBox} className="w-full h-full opacity-60">
                    {/* Render a context-grid around it faintly */}
                    <g opacity="0.1">
                        {[...Array(5)].map((_, i) => (
                            <line key={`v-${i}`} x1={tileData.x - 30 + (i * 15)} y1={tileData.y - 30} x2={tileData.x - 30 + (i * 15)} y2={tileData.y + 45} stroke="white" strokeWidth="0.5" />
                        ))}
                        {[...Array(5)].map((_, i) => (
                            <line key={`h-${i}`} y1={tileData.y - 30 + (i * 15)} x1={tileData.x - 30} y2={tileData.y - 30 + (i * 15)} x2={tileData.x + 45} stroke="white" strokeWidth="0.5" />
                        ))}
                    </g>

                    {/* The Target Tile */}
                    <rect
                        x={tileData.x} y={tileData.y} width="15" height="15"
                        fill={tileData.type === 'Live Mulch' ? "rgba(16, 185, 129, 0.4)" : "rgba(245, 158, 11, 0.4)"}
                        stroke="rgba(16, 185, 129, 0.8)"
                        strokeWidth="1"
                        className="animate-pulse"
                    />
                    {/* Targeting Crosshair */}
                    <circle cx={tileData.x + 7.5} cy={tileData.y + 7.5} r="2" fill="white" />
                    <line x1={tileData.x + 7.5} y1={tileData.y - 5} x2={tileData.x + 7.5} y2={tileData.y + 20} stroke="rgba(255,255,255,0.5)" strokeWidth="0.5" />
                    <line x1={tileData.x - 5} y1={tileData.y + 7.5} x2={tileData.x + 20} y2={tileData.y + 7.5} stroke="rgba(255,255,255,0.5)" strokeWidth="0.5" />
                </svg>

                <div className="absolute bottom-2 left-2 right-2 bg-black/80 backdrop-blur border border-white/10 rounded-lg p-2 flex items-center justify-between">
                    <div>
                        <p className="text-[9px] font-black uppercase text-white flex items-center gap-1 tracking-widest">
                            <Leaf size={10} className={tileData.type === 'Live Mulch' ? 'text-emerald-400' : 'text-amber-400'} />
                            {tileData.type} Cover
                        </p>
                        <p className="text-[8px] text-neutral-400 mt-0.5">Sponge Factor: {tileData.ndmi}% NDMI</p>
                    </div>
                    <div className="text-right">
                        <p className="text-[8px] text-neutral-500 uppercase font-black">Nitrogen</p>
                        <p className="text-[9px] font-bold text-center text-emerald-400 mt-0.5 bg-emerald-500/10 px-1 rounded">{tileData.nitrogenStatus}</p>
                    </div>
                </div>
            </div>

            <div className="bg-black/80 px-3 py-1.5 flex items-center gap-2">
                <Info size={10} className="text-neutral-500 flex-shrink-0" />
                <p className="text-[8px] text-neutral-400 leading-tight">
                    You are purchasing food grown specifically on this 10x10 meter plot by {farmerName}.
                </p>
            </div>
        </div>
    );
}
