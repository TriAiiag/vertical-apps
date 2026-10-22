"use client"

import { useState } from "react";
import { MoveHorizontal } from "lucide-react";

interface Product3DSpinProps {
    frames: string[];
}

export function Product3DSpin({ frames }: Product3DSpinProps) {
    const [frameIndex, setFrameIndex] = useState(0);
    const isMultiFrame = frames.length >= 8;

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!isMultiFrame) return;
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const x = e.clientX - rect.left;
        const percentage = Math.max(0, Math.min(x / rect.width, 1));
        const index = Math.floor(percentage * frames.length);
        setFrameIndex(Math.min(index, frames.length - 1));
    };

    const handleTouchMove = (e: React.TouchEvent) => {
        if (!isMultiFrame) return;
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const x = e.touches[0].clientX - rect.left;
        const percentage = Math.max(0, Math.min(x / rect.width, 1));
        const index = Math.floor(percentage * frames.length);
        setFrameIndex(Math.min(index, frames.length - 1));
    };

    if (frames.length === 0) {
        return (
            <div className="relative aspect-square bg-white/5 rounded-2xl overflow-hidden border border-white/10 flex flex-col items-center justify-center p-4 text-center">
                <p className="text-amber-400 font-semibold text-xs">ప్రత్యక్ష చిత్రం అందుబాటులో లేదు</p>
                <p className="text-neutral-500 text-[10px] mt-1">Live harvest capture pending field verification</p>
            </div>
        );
    }

    return (
        <div
            className={`relative aspect-square bg-white/5 rounded-2xl overflow-hidden border border-white/10 group ${
                isMultiFrame ? "cursor-ew-resize touch-pan-y" : ""
            }`}
            onMouseMove={handleMouseMove}
            onTouchMove={handleTouchMove}
        >
            <img
                src={frames[isMultiFrame ? frameIndex : 0]}
                alt="Product View"
                className="w-full h-full object-cover transition-opacity duration-75"
            />

            {isMultiFrame && (
                <>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-center pb-4">
                        <div className="flex items-center gap-2 px-3 py-1 bg-white text-black rounded-full shadow-2xl">
                            <MoveHorizontal size={14} />
                            <span className="text-[10px] font-black uppercase tracking-tighter">Slide to Spin 360°</span>
                        </div>
                    </div>

                    <div className="absolute top-4 right-4 px-2 py-0.5 bg-emerald-500 text-black rounded text-[8px] font-black uppercase tracking-wider">
                        360° Harvest View
                    </div>
                </>
            )}
        </div>
    );
}
