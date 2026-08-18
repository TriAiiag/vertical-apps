"use client"

import { useState } from "react";
import {
    X,
    CheckCircle2,
    Edit3,
    Play,
    ShieldCheck,
    Flame,
    Zap
} from "lucide-react";

interface BriefingApprovalModalProps {
    isOpen: boolean;
    onClose: () => void;
    onApprove: (finalScript: any) => void;
    brief: any;
}

export function BriefingApprovalModal({ isOpen, onClose, onApprove, brief }: BriefingApprovalModalProps) {
    const [script, setScript] = useState(brief?.draftScript || []);
    const [isProcessing, setIsProcessing] = useState(false);

    if (!isOpen || !brief) return null;

    const handleTextChange = (index: number, newText: string) => {
        const updated = [...script];
        updated[index].text = newText;
        setScript(updated);
    };

    const handleApprove = async () => {
        setIsProcessing(true);
        await new Promise(r => setTimeout(r, 2000));
        onApprove(script);
        setIsProcessing(false);
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-black/90 backdrop-blur-2xl"
                onClick={onClose}
                role="button"
                tabIndex={0}
                aria-label="Close modal backdrop"
                onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                        onClose();
                    }
                }}
            />

            {/* Modal */}
            <div className="relative w-full max-w-2xl bg-[#0a0a0a] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl animate-in fade-in zoom-in duration-300">
                {/* Header */}
                <div className="p-8 border-b border-white/5 flex items-center justify-between">
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 text-[8px] font-black uppercase tracking-widest rounded-full border border-emerald-500/20">
                                S{brief.episode.season} E{brief.episode.episode}
                            </span>
                            <h2 className="text-xl font-black text-white uppercase tracking-tighter italic">Weekly Restoration Brief</h2>
                        </div>
                        <p className="text-neutral-500 text-[10px] font-medium tracking-tight">Reviewing the narrative of purity for the week.</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-3 bg-white/5 hover:bg-white/10 rounded-full transition-colors"
                    >
                        <X size={18} className="text-neutral-400" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-8 max-h-[60vh] overflow-y-auto custom-scrollbar">
                    <div className="space-y-6">
                        {/* Top Highlights */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="p-4 bg-white/[0.02] border border-white/5 rounded-2xl">
                                <span className="text-[8px] font-black text-neutral-500 uppercase tracking-widest block mb-2">Top Clip</span>
                                <div className="flex items-center gap-3 text-white">
                                    <Play size={14} className="text-emerald-400" />
                                    <span className="text-[10px] font-bold">Harvest Joy (9.8 Energy)</span>
                                </div>
                            </div>
                            <div className="p-4 bg-white/[0.02] border border-white/5 rounded-2xl">
                                <span className="text-[8px] font-black text-neutral-500 uppercase tracking-widest block mb-2">High-Confidence Diagnostic</span>
                                <div className="flex items-center gap-3 text-white">
                                    <ShieldCheck size={14} className="text-emerald-400" />
                                    <span className="text-[10px] font-bold">Resilience Validated (96%)</span>
                                </div>
                            </div>
                        </div>

                        {/* Script Editor */}
                        <div className="space-y-4">
                            <h4 className="text-[10px] font-black text-white uppercase tracking-widest flex items-center gap-2">
                                <Edit3 size={12} className="text-emerald-400" />
                                Narrative Editor
                            </h4>
                            <div className="space-y-3">
                                {script.map((segment: any, idx: number) => (
                                    <div key={idx} className="group relative">
                                        <div className="absolute -left-3 top-1/2 -translate-x-full -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <span className="text-[8px] font-mono text-emerald-500/40">{segment.time}s</span>
                                        </div>
                                        <textarea
                                            value={segment.text}
                                            onChange={(e) => handleTextChange(idx, e.target.value)}
                                            rows={2}
                                            className="w-full bg-white/[0.02] border border-white/5 rounded-xl p-4 text-[11px] text-neutral-300 font-medium focus:outline-none focus:border-emerald-500/20 transition-all resize-none"
                                        />
                                        {segment.overlay && (
                                            <div className="absolute right-3 top-3 px-2 py-0.5 bg-black/60 backdrop-blur-md rounded-full border border-white/10">
                                                <span className="text-[7px] font-black text-emerald-400 uppercase tracking-tighter">
                                                    Overlay: {segment.overlay.metric}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="p-8 border-t border-white/5 bg-white/[0.01] flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2">
                            <Zap size={14} className="text-emerald-400" />
                            <span className="text-[9px] font-black text-white uppercase tracking-widest">4K Post-Process Ready</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Flame size={14} className="text-orange-400" />
                            <span className="text-[9px] font-black text-white uppercase tracking-widest">Youth Hero Profile</span>
                        </div>
                    </div>

                    <button
                        onClick={handleApprove}
                        disabled={isProcessing}
                        className="px-8 py-4 bg-emerald-500 text-black font-black text-[11px] uppercase tracking-widest rounded-2xl hover:scale-105 active:scale-95 transition-all shadow-xl shadow-emerald-500/20 flex items-center gap-3 disabled:opacity-50"
                    >
                        {isProcessing ? (
                            <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                        ) : (
                            <>
                                <span>Approve Narrative</span>
                                <CheckCircle2 size={16} />
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}
