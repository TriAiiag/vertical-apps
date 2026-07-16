"use client"

import { useState } from "react";
import { MoveHorizontal } from "lucide-react";

interface Product3DSpinProps {
    frames: string[];
}

export function Product3DSpin({ frames }: Product3DSpinProps) {
    const [frameIndex, setFrameIndex] = useState(0);

    const handleMouseMove = (e: React.MouseEvent) => {
        if (frames.length < 2) return;
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const x = e.clientX - rect.left;
        const percentage = Math.max(0, Math.min(x / rect.width, 1));
        const index = Math.floor(percentage * frames.length);
        setFrameIndex(Math.min(index, frames.length - 1));
    };

    const handleTouchMove = (e: React.TouchEvent) => {
        if (frames.length < 2) return;
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const x = e.touches[0].clientX - rect.left;
        const percentage = Math.max(0, Math.min(x / rect.width, 1));
        const index = Math.floor(percentage * frames.length);
        setFrameIndex(Math.min(index, frames.length - 1));
    };

    return (
        <div
            className="relative aspect-square bg-white/5 rounded-2xl overflow-hidden cursor-ew-resize border border-white/10 group touch-pan-y"
            onMouseMove={handleMouseMove}
            onTouchMove={handleTouchMove}
        >
            {frames.length > 0 ? (
                <img
                    src={frames[frameIndex]}
                    alt="360 View"
                    className="w-full h-full object-cover transition-opacity duration-75"
                />
            ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                    <div className="w-12 h-12 rounded-full border-2 border-dashed border-white/20 animate-spin" />
                    <span className="text-[10px] text-neutral-500 font-bold uppercase tracking-widest">Generating 3D Reality...</span>
                </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-center pb-4">
                <div className="flex items-center gap-2 px-3 py-1 bg-white text-black rounded-full shadow-2xl">
                    <MoveHorizontal size={14} />
                    <span className="text-[10px] font-black uppercase tracking-tighter">Slide to Spin Pure Crop</span>
                </div>
            </div>

            <div className="absolute top-4 right-4 px-2 py-0.5 bg-emerald-500 text-black rounded text-[8px] font-black uppercase">
                AI 3D RECONSTRUCTION
            </div>
        </div>
    );
}
