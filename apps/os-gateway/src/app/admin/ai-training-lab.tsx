"use client"

import { useState, useMemo, useEffect } from "react";
import { Upload, X, Check, Brain, Image as ImageIcon, Sparkles, Edit3, Save, Zap, Loader2, BarChart3, ShieldCheck, BookOpen, Layers, Thermometer, Video, Cpu } from "lucide-react";
import { submitTrainingFeedback, bridgeToEnsembleModel } from "../../lib/ai/training-data";
import { visionBatchLabeler, LabelingProgress } from "../../lib/ai/vision-batch-labeler";
import { thermalGuard, ThermalState } from "../../lib/ai/thermal-guard";

interface SeedImage {
    id: string;
    file: File;
    preview: string;
    status: 'pending' | 'analyzing' | 'suggested' | 'learning' | 'bridged' | 'verified';
    suggestion?: string;
    originalSuggestion?: string;
    sourceType: 'real' | 'scraped' | 'synthetic';
    remedyLink?: string;
    isVerifiedBy4Judges: boolean;
}

export function AITrainingLab() {
    const [images, setImages] = useState<SeedImage[]>([]);
    const [isGlobalLearning, setIsGlobalLearning] = useState(false);
    const [isEditing, setIsEditing] = useState<string | null>(null);
    const [batchProgress, setBatchProgress] = useState<LabelingProgress | null>(null);
    const [thermalStats, setThermalStats] = useState<ThermalState | null>(null);
    const [splitStats, setSplitStats] = useState<{ pathologist: number, botanist: number, geologist: number } | null>(null);

    useEffect(() => {
        const interval = setInterval(() => {
            setThermalStats(thermalGuard.getHeartbeat());
        }, 2000);
        return () => clearInterval(interval);
    }, []);

    const startBulkLabeling = async () => {
        if (images.length === 0) return;

        const files = images.filter(img => img.status === 'pending').map(img => img.file);
        if (files.length === 0) return;

        console.warn(`[LAB] Starting bulk labeling for ${files.length} assets...`);

        await visionBatchLabeler.processBatch(files, (progress) => {
            setBatchProgress(progress);
        });

        console.warn("Bulk Labeling Complete. Labels have been injected into the Evidence Vault.");
    };

    const toggleINT4Mode = () => {
        thermalGuard.architectureMode = thermalGuard.architectureMode === 'X86_FP16' ? 'ANDROID_INT4' : 'X86_FP16';
        setThermalStats(thermalGuard.getHeartbeat());
    };

    const VRIKSHAYURVEDA_REMEDIES = [
        "Milk & Turmeric Spray",
        "Neem Oil Extraction",
        "Cow Urine Fermentation",
        "Ash & Water Paste",
        "Ginger-Garlic Extract"
    ];

    const classBalance = useMemo(() => {
        const counts: Record<string, number> = {};
        images.forEach(img => {
            if (img.suggestion) {
                counts[img.suggestion] = (counts[img.suggestion] || 0) + 1;
            }
        });
        return Object.entries(counts).sort((a, b) => b[1] - a[1]);
    }, [images]);

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files) return;

        const newFiles = Array.from(e.target.files).map(file => ({
            id: Math.random().toString(36).substring(7),
            file,
            preview: URL.createObjectURL(file),
            status: 'pending' as const,
            sourceType: 'real' as const,
            isVerifiedBy4Judges: false
        }));

        setImages(prev => [...prev, ...newFiles]);
    };

    const removeImage = (id: string) => {
        setImages(prev => prev.filter(img => img.id !== id));
    };

    const getBase64 = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => {
                const result = reader.result as string;
                resolve(result.split(',')[1] || result);
            };
            reader.onerror = error => reject(error);
        });
    };

    const analyzeImage = async (id: string) => {
        const imgObj = images.find(i => i.id === id);
        if (!imgObj) return;

        setImages(prev => prev.map(img =>
            img.id === id ? { ...img, status: 'analyzing' } : img
        ));

        try {
            const base64 = await getBase64(imgObj.file);
            const res = await fetch("/api/arbiter", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    flow_type: "VISION",
                    farmer_profile: { farmer_id: "lab_admin", market: "demo" },
                    images: [base64],
                    lat: 17.3850,
                    lng: 78.4867,
                    crop_name: "Lab Sample"
                })
            });
            
            if (!res.ok) throw new Error("Arbiter API failed");
            
            const data = await res.json();
            const suggestion = data?.final_diagnosis || "Unknown Condition";

            setImages(prev => prev.map(img =>
                img.id === id ? {
                    ...img,
                    status: 'suggested',
                    suggestion,
                    originalSuggestion: suggestion
                } : img
            ));
        } catch (error) {
            console.error("AI Analysis Failed", error);
            setImages(prev => prev.map(img =>
                img.id === id ? { ...img, status: 'pending' } : img
            ));
        }
    };

    const handleLabelChange = (id: string, newLabel: string) => {
        setImages(prev => prev.map(img =>
            img.id === id ? { ...img, suggestion: newLabel } : img
        ));
    };

    const updateImageMetadata = (id: string, updates: Partial<SeedImage>) => {
        setImages(prev => prev.map(img =>
            img.id === id ? { ...img, ...updates } : img
        ));
    };

    const submitToStudent = async (id: string) => {
        const img = images.find(i => i.id === id);
        if (!img || !img.suggestion) return;

        setImages(prev => prev.map(i => i.id === id ? { ...i, status: 'learning' } : i));
        setIsEditing(null);

        await submitTrainingFeedback(
            img.preview,
            img.originalSuggestion || "Unknown",
            img.suggestion,
            img.sourceType,
            img.remedyLink,
            img.isVerifiedBy4Judges
        );

        setImages(prev => prev.map(i => i.id === id ? { ...i, status: 'bridged' } : i));
    };

    const bridgeAll = async () => {
        setIsGlobalLearning(true);
        const stats = await bridgeToEnsembleModel("batch-001");
        setSplitStats(stats);

        setImages(prev => prev.map(img =>
            img.status === 'bridged' ? { ...img, status: 'verified' } : img
        ));
        setIsGlobalLearning(false);
    };

    return (
        <div className="space-y-6">
            <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-xl p-4 flex items-start justify-between gap-4 relative overflow-hidden">
                {splitStats && (
                    <div className="absolute top-0 right-0 bottom-0 left-1/2 bg-gradient-to-r from-transparent to-emerald-500/10 pointer-events-none" />
                )}

                <div className="flex items-start gap-4 z-10">
                    <div className="p-2 bg-emerald-500/20 rounded-lg text-emerald-400">
                        <Brain size={24} />
                    </div>
                    <div>
                        <h3 className="text-white font-bold">AI Training Lab (MoE)</h3>
                        <p className="text-neutral-400 text-sm mt-1">
                            Balance the <strong>Sovereign Ensemble</strong> with synthetic data.
                        </p>

                        {splitStats && (
                            <div className="flex items-center gap-3 mt-3 text-[10px] font-mono font-bold tracking-widest text-emerald-400/80">
                                <span title="Pathologist Specialization">🦠 {splitStats.pathologist} Disease</span>
                                <span title="Botanist Specialization">🌿 {splitStats.botanist} Growth</span>
                                <span title="Geologist Specialization">🪨 {splitStats.geologist} Soil</span>
                            </div>
                        )}
                    </div>
                </div>

                <div className="z-10 flex flex-col items-end gap-2">
                    {images.some(img => img.status === 'bridged') && (
                        <button
                            onClick={bridgeAll}
                            disabled={isGlobalLearning}
                            className="px-4 py-2 bg-emerald-500 text-black font-black text-[10px] uppercase tracking-widest rounded-lg hover:scale-105 transition-all flex items-center gap-2"
                        >
                            {isGlobalLearning ? <Loader2 className="animate-spin" size={14} /> : <Zap size={14} fill="currentColor" />}
                            {isGlobalLearning ? "Routing to Specialists..." : "Initiate Sovereign Split"}
                        </button>
                    )}
                </div>
            </div>

            {/* 🌋 BULK VIDEO/IMAGE INTAKE (PHASE 4.9.5) */}
            <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-2xl p-6 relative overflow-hidden group">
                <div className="absolute top-0 right-0 p-8 opacity-10 blur-xl pointer-events-none">
                    <Video size={80} className="text-indigo-400" />
                </div>
                <div className="relative z-10">
                    <div className="flex justify-between items-start mb-4">
                        <div>
                            <h3 className="text-white font-bold flex items-center gap-2">
                                <Video className="text-indigo-400" size={18} />
                                Multi-Crop Auto-Labeler (Bulk)
                            </h3>
                            <div className="flex items-center gap-2 mt-2">
                                <p className="text-neutral-400 text-[10px] uppercase font-black tracking-widest">2,000+ Asset Capacity • Phase 6.6</p>
                                <button
                                    onClick={toggleINT4Mode}
                                    className={`ml-2 flex items-center gap-1.5 px-2 py-1 rounded border text-[9px] font-black uppercase tracking-widest transition-all
                                        ${thermalStats?.architectureMode === 'ANDROID_INT4'
                                            ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50'
                                            : 'bg-white/5 text-neutral-500 border-white/10 hover:text-white'}`}
                                >
                                    <Cpu size={10} />
                                    INT4 Edge Mode
                                </button>
                            </div>
                        </div>
                        {thermalStats && (
                            <div className="flex flex-col items-end gap-1">
                                <div className="flex items-center gap-2 bg-black/40 px-3 py-1.5 rounded-lg border border-white/5">
                                    <Thermometer size={12} className={thermalStats.isThrottling ? 'text-red-500 animate-pulse' : 'text-emerald-500'} />
                                    <span className="text-[10px] font-mono text-neutral-300">{Math.round(thermalStats.intensity * 100)}% Load</span>
                                </div>
                                <span className="text-[8px] text-neutral-500 font-mono">Pulse Delay: {Math.round(thermalStats.currentDelayMs)}ms</span>
                            </div>
                        )}
                    </div>

                    <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="bg-black/30 p-4 rounded-xl border border-white/5">
                                <div className="flex justify-between items-center mb-2">
                                    <span className="text-[10px] text-neutral-500 font-bold uppercase tracking-widest">Temporal Segmentation</span>
                                    <span className="text-emerald-500 text-[10px] font-black uppercase">Active</span>
                                </div>
                                <p className="text-[10px] text-neutral-400 leading-relaxed">
                                    AI is segmenting videos frame-by-frame. 4D Spatiotemporal analysis detects disease transitions.
                                </p>
                            </div>
                            <div className="bg-black/30 p-4 rounded-xl border border-white/5">
                                <div className="flex justify-between items-center mb-2">
                                    <span className="text-[10px] text-neutral-500 font-bold uppercase tracking-widest">Latent Clustering</span>
                                    <span className="text-blue-500 text-[10px] font-black uppercase">Enabled</span>
                                </div>
                                <p className="text-[10px] text-neutral-400 leading-relaxed">
                                    Local embedding scripts group similar frames to save Gemini quota. High-efficiency labeling.
                                </p>
                            </div>
                        </div>

                        {batchProgress ? (
                            <div className="space-y-2 py-2">
                                <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                                    <span className="text-indigo-400">Processing Batch...</span>
                                    <span className="text-white">{batchProgress.processed} / {batchProgress.total}</span>
                                </div>
                                <div className="w-full bg-black h-2 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-indigo-500 transition-all duration-1000"
                                        style={{ width: `${(batchProgress.processed / batchProgress.total) * 100}%` }}
                                    />
                                </div>
                                <div className="flex justify-between text-[9px] text-neutral-500 italic">
                                    <span>Current: {batchProgress.currentAsset}</span>
                                    <span>Errors: {batchProgress.errors}</span>
                                </div>
                            </div>
                        ) : (
                            <button
                                onClick={startBulkLabeling}
                                disabled={images.filter(i => i.status === 'pending').length === 0}
                                className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-black uppercase tracking-[0.2em] rounded-xl transition-all shadow-[0_0_20px_rgba(79,70,229,0.3)] flex items-center justify-center gap-2"
                            >
                                <Sparkles size={14} /> Start Intelligence Pulse (Bulk)
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* 📊 CLASS BALANCE CHART (PHASE 4.2.4) */}
            {images.length > 0 && (
                <div className="bg-white/[0.03] border border-white/5 rounded-2xl p-6">
                    <div className="flex items-center gap-2 mb-4">
                        <BarChart3 size={16} className="text-purple-400" />
                        <h4 className="text-white text-xs font-black uppercase tracking-widest">Class Balance Distribution</h4>
                    </div>
                    {classBalance.length === 0 ? (
                        <p className="text-neutral-500 text-[10px] italic">Run Teacher analysis to see distribution...</p>
                    ) : (
                        <div className="space-y-3">
                            {classBalance.map(([label, count]) => {
                                const percentage = (count / images.length) * 100;
                                return (
                                    <div key={label} className="space-y-1">
                                        <div className="flex justify-between text-[9px] font-bold text-neutral-400">
                                            <span>{label}</span>
                                            <span>{count} samples ({Math.round(percentage)}%)</span>
                                        </div>
                                        <div className="w-full h-1.5 bg-white/5 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-purple-500 transition-all duration-500"
                                                style={{ width: `${percentage}%` }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* Upload Area */}
            <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-white/10 rounded-2xl cursor-pointer hover:bg-white/5 hover:border-emerald-500/50 transition-all">
                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <Upload className="text-neutral-500 mb-2" size={24} />
                    <p className="text-sm text-neutral-400">
                        <span className="font-bold text-emerald-400">Tap to upload</span> field samples
                    </p>
                    <p className="text-[10px] text-neutral-500 mt-1 uppercase tracking-widest uppercase">Field Training Mode</p>
                </div>
                <input type="file" className="hidden" multiple accept="image/*" onChange={handleFileSelect} />
            </label>

            {/* Image Grid */}
            {images.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {images.map((img) => (
                        <div key={img.id} className="relative group bg-white/[0.03] border border-white/[0.05] rounded-xl overflow-hidden">
                            <div className="flex p-3 gap-3">
                                <div className="w-24 h-24 rounded-lg overflow-hidden flex-shrink-0 border border-white/10 relative">
                                    <img src={img.preview} alt="Upload" className="w-full h-full object-cover" />
                                    {img.isVerifiedBy4Judges && (
                                        <div className="absolute top-1 right-1 bg-emerald-500 text-black p-0.5 rounded shadow-lg">
                                            <ShieldCheck size={10} />
                                        </div>
                                    )}
                                </div>
                                <div className="flex-1 flex flex-col justify-between py-0.5">
                                    <div>
                                        {img.status === 'pending' && (
                                            <button
                                                onClick={() => analyzeImage(img.id)}
                                                className="text-[10px] font-bold uppercase tracking-widest text-emerald-400 flex items-center gap-1.5 hover:bg-emerald-500/10 px-2 py-1 rounded-md transition-all"
                                            >
                                                <Sparkles size={12} />
                                                Run Teacher (Gemini)
                                            </button>
                                        )}
                                        {img.status === 'analyzing' && (
                                            <div className="flex items-center gap-2">
                                                <Loader2 className="text-emerald-500 animate-spin" size={12} />
                                                <span className="text-[10px] text-emerald-500 font-bold uppercase tracking-widest">Teacher Analyzing...</span>
                                            </div>
                                        )}
                                        {(img.status === 'suggested' || img.status === 'learning' || img.status === 'bridged') && (
                                            <div className="space-y-1">
                                                <div className="flex items-center justify-between">
                                                    <p className="text-[9px] text-neutral-500 uppercase font-black tracking-tighter">AI Diagnosis:</p>
                                                    {img.status === 'suggested' && (
                                                        <div className="flex gap-2">
                                                            <button
                                                                onClick={() => updateImageMetadata(img.id, { isVerifiedBy4Judges: !img.isVerifiedBy4Judges })}
                                                                className={`p-1 rounded transition-colors ${img.isVerifiedBy4Judges ? 'text-emerald-500' : 'text-neutral-700'}`}
                                                                title="Verify by 4-Judges"
                                                            >
                                                                <ShieldCheck size={12} />
                                                            </button>
                                                            {isEditing !== img.id && (
                                                                <button onClick={() => setIsEditing(img.id)} className="text-neutral-600 hover:text-white transition-colors">
                                                                    <Edit3 size={10} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                                {isEditing === img.id ? (
                                                    <input
                                                        value={img.suggestion}
                                                        onChange={(e) => handleLabelChange(img.id, e.target.value)}
                                                        className="bg-black/40 border border-emerald-500/30 text-white text-xs px-2 py-1 rounded w-full focus:outline-none focus:border-emerald-500"
                                                        autoFocus
                                                    />
                                                ) : (
                                                    <p className="text-white text-sm font-bold truncate">{img.suggestion}</p>
                                                )}

                                                {img.originalSuggestion !== img.suggestion && !isEditing && (
                                                    <p className="text-[8px] text-amber-500/50 italic">Correction captured for student</p>
                                                )}
                                            </div>
                                        )}
                                        {img.status === 'learning' && (
                                            <div className="mt-2 flex items-center gap-2 text-blue-400 animate-pulse">
                                                <Brain size={12} />
                                                <span className="text-[9px] font-black uppercase tracking-widest">Learning...</span>
                                            </div>
                                        )}
                                        {img.status === 'bridged' && (
                                            <div className="mt-2 flex items-center gap-2 text-blue-500">
                                                <Check size={12} />
                                                <span className="text-[9px] font-black uppercase tracking-widest">In Student Buffer</span>
                                            </div>
                                        )}
                                        {img.status === 'verified' && (
                                            <div className="flex items-center gap-2 text-emerald-400">
                                                <Check size={14} />
                                                <span className="text-[10px] font-bold uppercase tracking-widest">Fine-Tuned &amp; Verified</span>
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex justify-between items-center">
                                        <div className="flex gap-2">
                                            {img.status === 'suggested' && (
                                                <button
                                                    onClick={() => submitToStudent(img.id)}
                                                    className="bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-tighter flex items-center gap-1"
                                                >
                                                    {isEditing === img.id ? <Save size={10} /> : <Check size={10} />}
                                                    {isEditing === img.id ? 'Save Label' : 'Confirm'}
                                                </button>
                                            )}
                                        </div>
                                        <button
                                            onClick={() => removeImage(img.id)}
                                            className="text-neutral-500 hover:text-white p-1"
                                        >
                                            <X size={14} />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* 🛠️ METADATA SELECTORS (PHASE 4.2.4) */}
                            {img.status === 'suggested' && !isEditing && (
                                <div className="px-3 pb-3 pt-1 border-t border-white/5 bg-black/20 flex flex-col gap-2">
                                    <div className="flex items-center gap-4">
                                        <div className="flex-1 flex items-center gap-1.5">
                                            <Layers size={10} className="text-neutral-500" />
                                            <select
                                                value={img.sourceType}
                                                onChange={(e) => updateImageMetadata(img.id, { sourceType: e.target.value as any })}
                                                className="bg-transparent text-[9px] text-neutral-400 font-bold uppercase focus:outline-none cursor-pointer hover:text-white transition-colors"
                                            >
                                                <option value="real">Real</option>
                                                <option value="scraped">Scraped</option>
                                                <option value="synthetic">Synthetic</option>
                                            </select>
                                        </div>
                                        <div className="flex-1 flex items-center gap-1.5">
                                            <BookOpen size={10} className="text-neutral-500" />
                                            <select
                                                value={img.remedyLink || ""}
                                                onChange={(e) => updateImageMetadata(img.id, { remedyLink: e.target.value })}
                                                className="bg-transparent text-[9px] text-neutral-400 font-bold uppercase focus:outline-none cursor-pointer hover:text-white transition-colors truncate max-w-[100px]"
                                            >
                                                <option value="">Remedy...</option>
                                                {VRIKSHAYURVEDA_REMEDIES.map(r => (
                                                    <option key={r} value={r}>{r}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
