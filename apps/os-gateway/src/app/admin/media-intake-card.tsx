"use client"

import { Search, Zap, Upload } from "lucide-react";

export function MediaIntakeCard() {
    return (
        <div className="w-full bg-indigo-500/10 border border-indigo-500/20 rounded-3xl p-6 sm:p-8 hover:bg-indigo-500/20 transition-colors relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-8 opacity-10 group-hover:opacity-20 transition-opacity">
                <Search size={64} className="text-indigo-500" />
            </div>
            <h2 className="text-lg font-bold text-white tracking-tight mb-2 flex items-center gap-2 relative z-10">
                <Zap className="text-amber-500" size={18} />
                Expert Media Intake
            </h2>
            <p className="text-neutral-400 text-xs mb-6 max-w-sm relative z-10 leading-relaxed">
                Upload raw farm media. The AI Expert Router will auto-label the images (Crop Type, Health Status) via Gemini to train the Student Model.
            </p>
            <button
                onClick={() => document.getElementById('media-upload-input')?.click()}
                className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold flex items-center gap-2 transition-colors relative z-10 shadow-[0_0_20px_rgba(79,70,229,0.3)]"
            >
                <Upload size={16} /> Select Raw Media
            </button>
            <input
                id="media-upload-input"
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={async (e) => {
                    if (e.target.files?.length) {
                        const { labelMediaWithGemini } = await import("../../lib/media/labeling");
                        labelMediaWithGemini(e.target.files[0]);
                        console.warn("Media successfully queued for Gemini Auto-Labeling.");
                    }
                }}
            />
        </div>
    );
}
