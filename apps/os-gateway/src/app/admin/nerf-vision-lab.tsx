"use client"
import { useState, useEffect, useRef } from "react";
import { Video, Cuboid, Zap, CheckCircle2, Loader2, Maximize, PlayCircle, Leaf } from "lucide-react";
import { thermalGuard } from "../../lib/ai/thermal-guard";

export function NerfVisionLab() {
    const [videoFile, setVideoFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [status, setStatus] = useState<'idle' | 'extracting' | 'computing' | 'ready'>('idle');
    const [progress, setProgress] = useState(0);

    const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setVideoFile(file);
            setPreviewUrl(URL.createObjectURL(file));
            setStatus('idle');
            setProgress(0);
        }
    };

    const processNeRF = async () => {
        if (!videoFile) return;

        // 1. Frame Extraction Simulation
        setStatus('extracting');
        for (let i = 0; i <= 100; i += 5) {
            await new Promise(r => setTimeout(r, 100)); // 2 seconds total for extraction
            setProgress(i);
        }

        // 2. Compute Radiance Field (Thermal Guard check-in for ASUS TUF)
        setStatus('computing');
        setProgress(0);
        await thermalGuard.checkIn(); // This will use the new Dynamic Throttling heartbeat

        for (let i = 0; i <= 100; i += 2) {
            await new Promise(r => setTimeout(r, 150)); // 7.5 seconds simulating NeRF training
            setProgress(i);
        }

        setStatus('ready');
    };

    return (
        <div className="w-full bg-neutral-900 border border-neutral-800 rounded-[28px] overflow-hidden relative">
            <div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center">
                <div className="p-6 bg-white/5 border border-white/10 rounded-2xl text-center max-w-sm">
                    <Cuboid size={48} className="text-violet-400 mx-auto mb-4" />
                    <h3 className="text-xl font-bold text-white mb-2">NeRF Vision Lab</h3>
                    <div className="inline-block px-3 py-1 bg-violet-500/20 text-violet-400 rounded-full text-[10px] font-black uppercase tracking-widest mb-4">Coming Soon</div>
                    <p className="text-neutral-400 text-sm">3D Agricultural Reconstruction is currently in beta. Expected release in Q4.</p>
                </div>
            </div>
            {/* Header */}
            <div className="p-6 border-b border-white/5 bg-gradient-to-r from-violet-500/10 to-transparent flex justify-between items-center">
                <div>
                    <h3 className="text-white font-bold text-lg flex items-center gap-2">
                        <Cuboid className="text-violet-400" size={20} />
                        NeRF Digital Twin Lab
                    </h3>
                    <p className="text-neutral-400 text-xs mt-1">Convert agricultural video clips into 3D Neural Radiance Fields for the Student Model.</p>
                </div>
                {status === 'computing' && (
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-violet-500/20 text-violet-300 rounded-full text-[10px] font-black uppercase tracking-widest animate-pulse">
                        <Zap size={12} fill="currentColor" /> Spatial Compute Active
                    </div>
                )}
            </div>

            {/* Main Lab Area */}
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">

                {/* Left Panel: Ingest & Status */}
                <div className="space-y-6">
                    {!videoFile ? (
                        <label htmlFor="nvl-video-file" className="flex flex-col items-center justify-center w-full h-48 border-2 border-dashed border-violet-500/30 rounded-2xl cursor-pointer hover:bg-violet-500/5 transition-all group">
                            <span className="sr-only">Upload plant video (Sovereign 3D Ingest)</span>
                            <div className="flex flex-col items-center justify-center pt-5 pb-6 text-violet-400 group-hover:text-violet-300 transition-colors gap-3">
                                <div className="p-4 bg-violet-500/20 rounded-full">
                                    <Video size={32} />
                                </div>
                                <div className="text-center">
                                    <p className="font-bold text-sm">Upload Plant Video</p>
                                    <p className="text-[10px] uppercase font-bold tracking-widest text-violet-500/60 mt-1">Sovereign 3D Ingest</p>
                                </div>
                            </div>
                            <input id="nvl-video-file" type="file" className="hidden" accept="video/mp4,video/webm" onChange={handleVideoSelect} />
                        </label>
                    ) : (
                        <div className="bg-black/50 rounded-2xl overflow-hidden relative border border-white/5 h-48 flex items-center justify-center">
                            <video src={previewUrl!} className="w-full h-full object-cover opacity-50" muted loop autoPlay playsInline />
                            <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black to-transparent">
                                <p className="text-[10px] font-bold text-white truncate truncate">{videoFile.name}</p>
                            </div>
                            {status === 'idle' && (
                                <button onClick={() => setVideoFile(null)} className="absolute top-2 right-2 bg-black/60 p-1.5 rounded-full hover:bg-black/80 text-neutral-400 hover:text-white transition-colors">
                                    <Zap size={14} className="rotate-45" />
                                </button>
                            )}
                        </div>
                    )}

                    {/* Progress Monitor */}
                    <div className="bg-black/40 rounded-xl p-4 border border-white/5 space-y-4">
                        <div className="flex justify-between items-center text-xs">
                            <span className="text-neutral-400 font-bold uppercase tracking-widest">Reconstruction Status</span>
                            {status === 'idle' && <span className="text-neutral-500">Awaiting Compute</span>}
                            {status === 'extracting' && <span className="text-blue-400 font-bold animate-pulse">Extracting Spatial Frames...</span>}
                            {status === 'computing' && <span className="text-violet-400 font-bold animate-pulse">Training NeRF Model...</span>}
                            {status === 'ready' && <span className="text-emerald-400 font-bold flex items-center gap-1"><CheckCircle2 size={12} /> Digital Twin Ready</span>}
                        </div>

                        {(status === 'extracting' || status === 'computing') && (
                            <div className="space-y-2">
                                <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden">
                                    <div
                                        className={`h-full transition-all duration-300 ${status === 'extracting' ? 'bg-blue-500' : 'bg-violet-500'}`}
                                        style={{ width: `${progress}%` }}
                                    />
                                </div>
                                <div className="flex justify-between text-[9px] text-neutral-500 font-mono">
                                    <span>{status === 'extracting' ? 'Stage 1/2' : 'Stage 2/2'}</span>
                                    <span>{progress}%</span>
                                </div>
                            </div>
                        )}

                        {status === 'idle' && videoFile && (
                            <button
                                onClick={processNeRF}
                                className="w-full bg-violet-600 hover:bg-violet-500 text-white py-2.5 rounded-lg text-xs font-black uppercase tracking-widest transition-colors shadow-[0_0_15px_rgba(139,92,246,0.3)] flex items-center justify-center gap-2"
                            >
                                <Cuboid size={14} /> Generate 3D Digital Twin
                            </button>
                        )}
                    </div>
                </div>

                {/* Right Panel: The 3D Viewport Simulation */}
                <div className="bg-black border border-white/10 rounded-2xl overflow-hidden relative min-h-[300px] flex items-center justify-center group pointer-events-none">
                    {/* Grid Background */}
                    <div className="absolute inset-0 bg-[url('/mock-grid.png')] opacity-10" />

                    {status !== 'ready' ? (
                        <div className="text-center relative z-10 text-neutral-600 flex flex-col items-center gap-2">
                            {status === 'computing' ? <Loader2 size={32} className="animate-spin text-violet-500/50" /> : <Cuboid size={48} strokeWidth={1} />}
                            <p className="text-[10px] uppercase font-black tracking-widest">{status === 'computing' ? 'Rendering Volumetric Data' : '3D Viewport Offline'}</p>
                        </div>
                    ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-auto">
                            {/* In a real implementation, this would be a <canvas> running Three.js or WebGL */}
                            <div className="relative w-48 h-48 animate-[spin_15s_linear_infinite] [transform-style:preserve-3d]">
                                <div className="absolute inset-0 flex items-center justify-center opacity-80 backdrop-blur-sm bg-emerald-500/10 border border-emerald-500/30 rounded-xl shadow-[0_0_50px_rgba(16,185,129,0.2)]">
                                    <Leaf size={64} className="text-emerald-400 drop-shadow-[0_0_15px_rgba(16,185,129,0.5)]" />
                                </div>
                            </div>
                            <div className="absolute bottom-4 left-4 right-4 flex justify-between items-center text-xs">
                                <span className="bg-black/60 px-2 py-1 rounded border border-white/10 text-emerald-400 font-mono">Volumetric Scan: Secure</span>
                                <button className="bg-white/10 hover:bg-white/20 p-1.5 rounded-lg transition-colors text-white">
                                    <Maximize size={14} />
                                </button>
                            </div>
                        </div>
                    )}
                </div>

            </div>
        </div>
    );
}
