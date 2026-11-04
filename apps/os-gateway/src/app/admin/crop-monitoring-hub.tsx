"use client"

import { useState, useEffect } from "react";
import {
    AlertTriangle,
    ChevronRight,
    Activity,
    Camera,
    History,
    Trash2,
    Sparkles,
    ShieldAlert,
    Youtube,
    Zap,
    Target,
    MapPin,
    ArrowRight,
    Play,
    Film,
    Share2,
    Languages,
    Clapperboard,
    CheckCircle2,
    Calendar
} from "lucide-react";
import {
    identifyDisease,
    getPredictiveAlerts,
    DiseaseAnalysis,
    calculateVitalityScore,
    PredictiveAlert,
    CONFIDENCE_THRESHOLD
} from "../../lib/ai/disease-detection";
import { extractTopFramesFromBlob } from "../../lib/ai/video-processor";
import { NLPMediator } from "../../lib/ai/nlp-mediator";
import { formatPublicJournal } from "../../lib/ai/public-journal";
import { IntelligenceDistiller } from "../../lib/ai/intelligence-distiller";
import { uploadToYouTubeDocumentary, uploadToBrandChannel } from "../../lib/integrations/youtube-doc";
import { VideoCamera, CameraMetadata } from "../../components/admin/video-camera";
import {
    generateRestorationScript,
    generateVoiceover,
    generateAutoShort,
    stitchMonthlyDocumentary,
    aggregateWeeklyData,
    WeeklyBrief,
    getEpisodeInfo,
    pushVoiceOfTheSoilToUpscale
} from "../../lib/media/media-engine";
import { BriefingApprovalModal } from "../../components/admin/briefing-approval-modal";
import { burnConfidenceToDB } from "../actions/confidence-actions";

export function CropMonitoringHub() {
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [isSweeping, setIsSweeping] = useState(false);
    const [isRecall, setIsRecall] = useState(false);
    const [showCamera, setShowCamera] = useState(false);
    const [cameraMode, setCameraMode] = useState<'sweep' | 'documentary' | 'scan'>('scan');
    const [isBackgroundUploading, setIsBackgroundUploading] = useState(false);
    const [isGeneratingMedia, setIsGeneratingMedia] = useState(false);
    const [lastVoiceoverUrl, setLastVoiceoverUrl] = useState<string | null>(null);
    const [selectedImages, setSelectedImages] = useState<string[]>([]);
    const [cropName, setCropName] = useState("Tomato"); // Default crop for demo
    const [detectedLanguage, setDetectedLanguage] = useState("Telugu");
    const [currentBrief, setCurrentBrief] = useState<WeeklyBrief | null>(null);
    const [secondaryQuestions, setSecondaryQuestions] = useState<any[] | null>(null);
    const [secondaryAnswers, setSecondaryAnswers] = useState<Record<string, string>>({});
    const [pendingAnalysisData, setPendingAnalysisData] = useState<{images: string[], meta: any} | null>(null);
    const [isBriefingModalOpen, setIsBriefingModalOpen] = useState(false);
    const [episodeInfo, setEpisodeInfo] = useState(getEpisodeInfo());
    const [predictiveAlerts, setPredictiveAlerts] = useState<PredictiveAlert[]>(getPredictiveAlerts(82));
    const [alerts, setAlerts] = useState<DiseaseAnalysis[]>([
        {
            disease_name: "Potential Vitality Signal",
            confidence: 0.88,
            urgency: "medium",
            suggestion: "The heart of the leaf is showing slight yellowing.",
            immediate_rescue: "Mist the leaves with biological essence.",
            soil_foundation: "Apply mulch to protecting the living earth.",
            remedy: "Neem & Turmeric Mist",
            soil_remedy: "Karanja Cake & Wood Ash",
            isRecall: false,
            isWithinBoundary: true
        }
    ]);

    const KUMAR_PLOT = {
        id: "kumar-plot-1",
        ownerId: "kumar-farmer",
        isVerified: true,
        points: [
            { lat: 14.650, lng: 77.810 },
            { lat: 14.655, lng: 77.810 },
            { lat: 14.655, lng: 77.815 },
            { lat: 14.650, lng: 77.815 }
        ]
    };

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (files.length > 0) {
            const preview = URL.createObjectURL(files[0]);
            setSelectedImages(prev => [...prev, preview].slice(0, 4));
        }
    };

    const handleAnswerChange = (questionId: string, answer: string) => {
        setSecondaryAnswers(prev => ({ ...prev, [questionId]: answer }));
    };

    const handleCameraSim = async (providedAnswers?: Record<string, string>) => {
        if (selectedImages.length < 4) return;

        setIsAnalyzing(true);
        const result = await identifyDisease(
            selectedImages, 14.6, 77.8, undefined, [KUMAR_PLOT], 
            cropName, detectedLanguage, KUMAR_PLOT.ownerId, undefined, providedAnswers
        );

        if (result.arbiter_status === 'SECONDARY_INSPECTION_REQUIRED') {
            setSecondaryQuestions(result.secondary_questions || []);
            setPendingAnalysisData({ images: selectedImages, meta: { lat: 14.6, lng: 77.8 } });
            setIsAnalyzing(false);
            return;
        }

        if (result.isRecall) {
            setIsRecall(true);
            await new Promise(r => setTimeout(r, 2000));
        }

        setAlerts(prev => [result, ...prev]);
        setSecondaryQuestions(null);
        setSecondaryAnswers({});
        setIsAnalyzing(false);
        setIsRecall(false);
    };

    const handleRecordingComplete = async (blob: Blob, meta: CameraMetadata, providedAnswers?: Record<string, string>) => {
        setShowCamera(false);

        if (cameraMode === 'scan' && meta.capturedImages) {
            setIsAnalyzing(true);
            const images = meta.capturedImages;

            const result = await identifyDisease(
                images, meta.lat || 14.6, meta.lng || 77.8, undefined, 
                [KUMAR_PLOT], cropName, detectedLanguage, KUMAR_PLOT.ownerId, undefined, providedAnswers
            );

            if (result.arbiter_status === 'SECONDARY_INSPECTION_REQUIRED') {
                setSecondaryQuestions(result.secondary_questions || []);
                setPendingAnalysisData({ images, meta });
                setIsAnalyzing(false);
                return;
            }

            await IntelligenceDistiller.logDistillation({
                images,
                lat: meta.lat || 14.6,
                lng: meta.lng || 77.8,
                timestamp: meta.timestamp,
                result,
                reasoning: result.reasoning
            }).catch(e => console.error("Distillation Log Failed:", e));

            setAlerts(prev => [{
                ...result,
                disease_name: result.disease_name,
                source_text: `Purity Protocol: 4-Image Verified | Atomic Hash Created`,
                type: 'scan' as any,
                confidence: result.confidence
            }, ...prev]);

            setSecondaryQuestions(null);
            setSecondaryAnswers({});
            setIsAnalyzing(false);
            return;
        }

        if (cameraMode === 'sweep') {
            setIsAnalyzing(true);
            const frames = await extractTopFramesFromBlob(blob);
            const result = await identifyDisease(
                frames, meta.lat || 14.6, meta.lng || 77.8, undefined, 
                [KUMAR_PLOT], cropName, detectedLanguage, KUMAR_PLOT.ownerId, undefined, providedAnswers
            );

            if (result.arbiter_status === 'SECONDARY_INSPECTION_REQUIRED') {
                setSecondaryQuestions(result.secondary_questions || []);
                setPendingAnalysisData({ images: frames, meta });
                setIsAnalyzing(false);
                return;
            }

            setAlerts(prev => [{
                ...result,
                disease_name: `${result.disease_name} (Sweep Optimized)`,
                source_text: `Loc: ${meta.lat?.toFixed(3)}, ${meta.lng?.toFixed(3)} | Voice: Active`,
                type: 'sweep',
                confidence: meta.maxDetection?.confidence || result.confidence
            }, ...prev]);

            if (result.confidence > 0.85) {
                NLPMediator.generateNutrientPulseReport(
                    result.disease_name.split(':')[0],
                    { rawSpectral: [] } as any,
                    result.suggestion,
                    "mock-product-id",
                    "batch-" + Date.now()
                ).catch(e => console.error("Report Pre-gen failed:", e));

                if (result.confidence > 0.90 && meta.maxDetection) {
                    await burnConfidenceToDB(meta.maxDetection.label, meta.maxDetection.confidence);
                }
            }
            const short = await generateAutoShort("captured_sweep.mp4", result);
            setSecondaryQuestions(null);
            setSecondaryAnswers({});
            setIsAnalyzing(false);
        } else {
            setIsBackgroundUploading(true);
            const youtubeUrl = await uploadToYouTubeDocumentary("captured_blob.mp4", {
                disease_name: "Morning Restoration Ritual",
                confidence: 0.98,
                suggestion: "Documenting the transition from chemical to living soil.",
                immediate_rescue: "Mist the canopy with biological essence.",
                soil_foundation: "Shield the earth with dried carbon layers."
            });

            const script = generateRestorationScript({ disease_name: "Restoration Story", remedy: "Natural Wisdom" });
            const voiceover = await generateVoiceover(script[0].text);
            setLastVoiceoverUrl(voiceover);

            setAlerts(prev => [{
                disease_name: "Intelligence Sync Complete",
                confidence: 1.0,
                urgency: "low",
                suggestion: "Observation validated by your Silent Partner, Triaiiag.",
                immediate_rescue: "Cinematic 4K Upscale triggered for Brand Channel.",
                soil_foundation: "The Learning System has successfully logged this purity narrative.",
                remedy: "Multimedia Validation",
                soil_remedy: "N/A",
                source_text: `Doc: ${youtubeUrl}`,
                isRecall: false,
                isVerifiedObservation: true,
                isWithinBoundary: true
            }, ...prev]);
            setIsBackgroundUploading(false);
        }
    };

    const submitSecondaryAnswers = async () => {
        if (!pendingAnalysisData) return;
        setIsAnalyzing(true);
        
        // Re-trigger the analysis with answers
        if (pendingAnalysisData.meta.capturedImages) {
            // It was a real camera capture
            await handleRecordingComplete(new Blob(), pendingAnalysisData.meta, secondaryAnswers);
        } else {
            // It was a sim capture
            await handleCameraSim(secondaryAnswers);
        }
    };

    const handleMonthlyStitch = async () => {
        setIsGeneratingMedia(true);
        const docLink = await stitchMonthlyDocumentary(["clip1", "clip2", "clip3"], true);
        console.warn(`Monthly Documentary Stitched: ${docLink}`);
        setIsGeneratingMedia(false);
    };

    const handleTriggerWeeklyBrief = async () => {
        setIsGeneratingMedia(true);
        const brief = await aggregateWeeklyData();
        setCurrentBrief(brief);
        setIsBriefingModalOpen(true);
        setIsGeneratingMedia(false);
    };

    const handleApproveBrief = async (finalScript: any) => {
        setIsBriefingModalOpen(false);
        setIsGeneratingMedia(true);
        try {
            const docLink = await stitchMonthlyDocumentary(["clip1", "clip2", "clip3"], true);
            console.warn(`Weekly Episode Approved & Stitched: ${docLink}`);
        } catch (error: any) {
            console.warn(error.message);
        }
        setIsGeneratingMedia(false);
    };

    const vitality = calculateVitalityScore(9, 8, 9.5, 8.5);

    useEffect(() => {
        stitchMonthlyDocumentary(["clip_intro", "clip_transformation"], true);
        pushVoiceOfTheSoilToUpscale();
    }, []);

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            {predictiveAlerts.map((alert, idx) => (
                <div key={idx} className="bg-amber-500 text-black p-4 rounded-2xl flex items-center justify-between shadow-xl shadow-amber-500/10">
                    <div className="flex items-center gap-4">
                        <div className="p-2 bg-black/10 rounded-xl">
                            <AlertTriangle size={20} />
                        </div>
                        <div>
                            <h4 className="font-black text-[12px] uppercase tracking-wider">{alert.title}</h4>
                            <p className="text-[11px] font-bold opacity-80">{alert.message} <span className="underline">{alert.action}</span></p>
                        </div>
                    </div>
                </div>
            ))}

            {/* PHASE 4.2.6: GUARDIAN'S RHYTHM TRACKER */}
            <div className="bg-black/40 backdrop-blur-xl border border-emerald-500/30 rounded-[32px] p-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-[0_0_40px_rgba(16,185,129,0.1)]">
                <div className="flex-1 space-y-3">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center border border-emerald-500/30">
                            <Sparkles size={18} className="text-emerald-400" />
                        </div>
                        <div>
                            <h3 className="text-white font-black text-lg uppercase tracking-widest leading-none">Guardian's Rhythm</h3>
                            <p className="text-emerald-500 text-[10px] font-bold uppercase tracking-widest mt-1">Status: Active &amp; Synchronized</p>
                        </div>
                    </div>
                    {/* Cycle Progress Bar */}
                    <div className="space-y-1.5 w-full max-w-sm">
                        <div className="flex justify-between items-end">
                            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest">Crop Cycle Progress</span>
                            <span className="text-emerald-400 font-black text-xs">Day 45 / 90</span>
                        </div>
                        <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden border border-white/10">
                            <div className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full" style={{ width: '50%' }} />
                        </div>
                        <p className="text-[9px] text-neutral-500 italic">Supreme Pulse Final Certification Pending</p>
                    </div>
                </div>

                <div className="flex items-center gap-6">
                    <div className="text-center">
                        <p className="text-[10px] font-black uppercase tracking-widest text-neutral-500 mb-2">Next Purity Scan</p>
                        <div className="px-4 py-2 bg-black/60 border border-white/10 rounded-xl">
                            <p className="text-lg font-black text-white">12h : 45m</p>
                        </div>
                    </div>
                    <div className="h-12 w-px bg-white/10" />
                    <div className="text-center">
                        <p className="text-[10px] font-black uppercase tracking-widest text-neutral-500 mb-2">Grace Vault (Reserves)</p>
                        <div className="flex items-center gap-2 justify-center">
                            {[1, 2, 3].map((g) => (
                                <div key={g} className={`w-3 h-8 rounded-full ${g <= 2 ? 'bg-amber-500' : 'bg-white/10'}`} />
                            ))}
                        </div>
                        <p className="text-[9px] text-amber-500 font-bold mt-2 uppercase tracking-tight">2/3 Remaining</p>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-gradient-to-br from-emerald-500/10 to-blue-500/10 border border-white/10 rounded-3xl p-6 flex flex-col justify-between gap-6">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-xl bg-black/40 flex items-center justify-center text-emerald-400 border border-emerald-500/10">
                            <Camera size={20} />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-white leading-tight">Manual Purity Scan</h3>
                            <p className="text-neutral-500 text-[9px] font-bold uppercase tracking-widest mt-1">3 Leaf + 1 Soil Mandate</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                        {[0, 1, 2, 3].map((i) => (
                            <div key={i} className="aspect-square rounded-lg bg-black/40 border border-white/5 overflow-hidden relative">
                                {selectedImages[i] ? (
                                    <img src={selectedImages[i]} alt="" className="w-full h-full object-cover" />
                                ) : (
                                    <label className="w-full h-full flex items-center justify-center cursor-pointer hover:bg-white/5 transition-colors">
                                        <Camera size={14} className="text-neutral-700" />
                                        <input type="file" className="hidden" onChange={handleFileSelect} />
                                    </label>
                                )}
                                <span className="absolute bottom-1 left-1 text-[7px] font-black text-white/20 uppercase">
                                    {i === 3 ? "Soil" : `Leaf ${i + 1}`}
                                </span>
                            </div>
                        ))}
                    </div>

                    <button
                        onClick={() => handleCameraSim()}
                        disabled={isAnalyzing || selectedImages.length < 4}
                        className="w-full py-4 bg-emerald-500 text-black font-black text-[10px] uppercase tracking-widest rounded-2xl hover:scale-[1.02] active:scale-98 transition-all shadow-xl shadow-emerald-500/10 disabled:opacity-20"
                    >
                        {isRecall ? (
                            <span className="animate-pulse">Consulting The Learning System...</span>
                        ) : isAnalyzing ? (
                            "Intelligence Analysis..."
                        ) : (
                            <>
                                <span>Record Purity</span>
                                {selectedImages.length < 4 && (
                                    <span className="block text-[7px] opacity-60 normal-case mt-1">Upload {4 - selectedImages.length} more images</span>
                                )}
                            </>
                        )}
                    </button>
                </div>

                <div className="bg-gradient-to-br from-blue-500/10 to-indigo-500/10 border border-white/10 rounded-3xl p-6 flex flex-col justify-between gap-6">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-xl bg-black/40 flex items-center justify-center text-blue-400 border border-blue-500/10">
                            <Activity size={20} />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-white leading-tight">Field Purity Scan</h3>
                            <div className="flex gap-2 mt-1">
                                <button
                                    onClick={() => setCameraMode('scan')}
                                    className={`text-[8px] font-black uppercase px-2 py-0.5 rounded ${cameraMode === 'scan' ? 'bg-emerald-500 text-black' : 'bg-white/5 text-neutral-500'}`}
                                >
                                    Purity (4-Img)
                                </button>
                                <button
                                    onClick={() => setCameraMode('sweep')}
                                    className={`text-[8px] font-black uppercase px-2 py-0.5 rounded ${cameraMode === 'sweep' ? 'bg-blue-500 text-white' : 'bg-white/5 text-neutral-500'}`}
                                >
                                    Sweep (20s)
                                </button>
                                <button
                                    onClick={() => setCameraMode('documentary')}
                                    className={`text-[8px] font-black uppercase px-2 py-0.5 rounded ${cameraMode === 'documentary' ? 'bg-indigo-500 text-white' : 'bg-white/5 text-neutral-500'}`}
                                >
                                    Story (10m)
                                </button>
                            </div>
                        </div>
                    </div>
                    {showCamera ? (
                        <VideoCamera mode={cameraMode} onRecordingComplete={handleRecordingComplete} />
                    ) : (
                        <button
                            onClick={() => setShowCamera(true)}
                            disabled={isBackgroundUploading}
                            className="w-full py-4 bg-blue-500 text-white font-black text-[10px] uppercase tracking-widest rounded-2xl hover:scale-[1.02] active:scale-98 transition-all shadow-xl shadow-blue-500/10 disabled:opacity-50"
                        >
                            {isBackgroundUploading ? "Syncing Documentary..." : `Launch ${cameraMode === 'scan' ? 'Purity Scan' : cameraMode === 'sweep' ? 'AI Sweep' : 'Story Recorder'}`}
                        </button>
                    )}
                </div>
            </div>

            {/* PHASE 4.9.5: ARBITER CONFLICT RESOLUTION UI */}
            {secondaryQuestions && secondaryQuestions.length > 0 && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-[32px] p-8 animate-in zoom-in-95 duration-300">
                    <div className="flex items-center gap-4 mb-6">
                        <div className="w-12 h-12 rounded-full bg-amber-500 flex items-center justify-center text-black">
                            <ShieldAlert size={24} />
                        </div>
                        <div>
                            <h3 className="text-white font-black text-xl uppercase tracking-widest">Secondary Inspection Required</h3>
                            <p className="text-amber-500 text-[10px] font-bold uppercase tracking-widest">Arbiter Policy: Safety Conflict Detected</p>
                        </div>
                    </div>

                    <div className="space-y-6">
                        {secondaryQuestions?.map((q) => (
                            <div key={q.id} className="space-y-3">
                                <div id={`cmh-q-${q.id}`} className="text-neutral-300 text-sm font-bold flex items-center gap-2">
                                    <div className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                    {q.question}
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3" role="group" aria-labelledby={`cmh-q-${q.id}`}>
                                    {q.options.map((opt: string) => (
                                        <button
                                            key={opt}
                                            onClick={() => handleAnswerChange(q.id, opt)}
                                            className={`py-3 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
                                                secondaryAnswers[q.id] === opt
                                                    ? "bg-amber-500 text-black border-amber-500"
                                                    : "bg-white/5 text-neutral-500 border-white/10 hover:border-white/20"
                                            }`}
                                        >
                                            {opt}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="mt-8 flex gap-4">
                        <button
                            onClick={submitSecondaryAnswers}
                            disabled={isAnalyzing || Object.keys(secondaryAnswers).length < (secondaryQuestions?.length || 0)}
                            className="flex-1 py-4 bg-amber-500 text-black font-black text-[12px] uppercase tracking-[0.2em] rounded-2xl hover:scale-[1.02] active:scale-98 transition-all shadow-2xl shadow-amber-500/20 disabled:opacity-30"
                        >
                            {isAnalyzing ? "Verifying..." : "Confirm Protocol Compliance"}
                        </button>
                        <button
                            onClick={() => { setSecondaryQuestions(null); setSecondaryAnswers({}); }}
                            className="px-8 py-4 bg-white/5 border border-white/10 text-neutral-500 font-black text-[10px] uppercase tracking-widest rounded-2xl hover:bg-white/10 transition-all"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="space-y-6">
                    <div className="flex items-center justify-between px-2">
                        <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-500 flex items-center gap-2">
                            <ShieldAlert size={14} className="text-amber-500" />
                            Restoration Logs
                        </h4>
                        <span className="text-[10px] font-bold text-neutral-600 tracking-widest">{alerts.length} Sessions</span>
                    </div>

                    <div className="space-y-4">
                        {alerts.map((alert, idx) => (
                            <div key={idx} className={`p-6 rounded-3xl border transition-all ${alert.urgency === 'high' ? 'bg-red-500/5 border-red-500/20' : 'bg-white/[0.03] border-white/10'}`}>
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            <span className={`px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest ${alert.urgency === 'high' ? 'bg-red-500 text-white' : 'bg-amber-500 text-black'}`}>
                                                {alert.urgency}
                                            </span>
                                            <h5 className="text-white font-bold">{alert.disease_name}</h5>
                                            {alert.type === 'scan' && (
                                                <span className="text-[8px] font-black bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded uppercase tracking-tighter">Purity Scan</span>
                                            )}
                                        </div>
                                        <button className="text-neutral-500 hover:text-white transition-colors" onClick={() => setAlerts(prev => prev.filter((_, i) => i !== idx))}>
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                    <p className="text-neutral-400 text-[11px] leading-relaxed italic">"{alert.suggestion}"</p>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        <div className="bg-blue-500/10 border border-blue-500/10 p-3 rounded-xl">
                                            <p className="text-[9px] font-black text-blue-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                                                <Activity size={10} /> [Immediate Rescue]
                                            </p>
                                            <p className="text-blue-300 text-[10px] font-bold leading-relaxed">{alert.immediate_rescue}</p>
                                        </div>
                                        <div className="bg-emerald-500/10 border border-emerald-500/10 p-3 rounded-xl">
                                            <p className="text-[9px] font-black text-emerald-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                                                <Sparkles size={10} /> [Soil Foundation]
                                            </p>
                                            <p className="text-emerald-400 text-[10px] font-bold leading-relaxed">{alert.soil_foundation}</p>
                                        </div>
                                    </div>
                                    {alert.source_text && (
                                        <div className="pt-2 border-t border-white/5">
                                            <p className="text-neutral-600 text-[8px] uppercase font-black tracking-widest">
                                                {alert.source_text}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="space-y-6">
                    <div className="bg-[#0f0f0f] border border-white/5 rounded-[32px] p-8 space-y-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 text-[8px] font-black uppercase tracking-widest rounded-full border border-emerald-500/20">
                                        S{episodeInfo.season} E{episodeInfo.episode}
                                    </span>
                                    <h4 className="text-white font-black text-sm uppercase tracking-tighter italic">Weekly Briefing Lab</h4>
                                </div>
                                <p className="text-neutral-500 text-[10px] font-medium tracking-tight">The Jayeone OS Storyteller is ready.</p>
                            </div>
                            <Calendar size={20} className="text-neutral-700" />
                        </div>

                        <div className="p-6 bg-white/[0.02] border border-white/5 rounded-2xl flex items-center justify-between group cursor-pointer hover:bg-white/[0.04] transition-all" onClick={handleTriggerWeeklyBrief}>
                            <div className="flex items-center gap-4">
                                <div className="w-10 h-10 bg-emerald-500/10 rounded-full flex items-center justify-center border border-emerald-500/20 group-hover:scale-110 transition-transform">
                                    <Clapperboard size={18} className="text-emerald-400" />
                                </div>
                                <div>
                                    <p className="text-white text-[11px] font-black uppercase tracking-widest">Sunday 08:00 AM Draft</p>
                                    <p className="text-neutral-500 text-[9px] font-medium tracking-tight">Top Performance: Fungal Resilience (96%)</p>
                                </div>
                            </div>
                            <ArrowRight size={16} className="text-neutral-700 group-hover:text-emerald-400 group-hover:translate-x-1 transition-all" />
                        </div>
                    </div>

                    <div className="bg-white/[0.03] border border-white/10 rounded-[40px] p-8 space-y-8 relative overflow-hidden">
                        <div className="absolute top-0 right-0 p-8 opacity-5">
                            <Activity size={120} className="text-emerald-500" />
                        </div>
                        <div>
                            <p className="text-4xl font-black text-white tracking-tighter">
                                {vitality.score}<span className="text-lg opacity-40">/10</span>
                            </p>
                            <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest mt-1">Consolidated Index</p>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            {[
                                { name: "Vigour", val: vitality.breakdown.vigour },
                                { name: "Color", val: vitality.breakdown.color },
                                { name: "Purity", val: vitality.breakdown.purity },
                                { name: "Essence", val: vitality.breakdown.essence }
                            ].map((item) => (
                                <div key={item.name} className="bg-white/5 p-4 rounded-2xl border border-white/5">
                                    <p className="text-[8px] font-black text-neutral-500 uppercase tracking-widest">{item.name}</p>
                                    <p className="text-lg font-black text-white mt-1">{item.val}</p>
                                    <div className="w-full h-1 bg-white/5 rounded-full mt-2 overflow-hidden">
                                        <div className="h-full bg-emerald-500" style={{ width: `${item.val * 10}%` }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            <BriefingApprovalModal
                isOpen={isBriefingModalOpen}
                onClose={() => setIsBriefingModalOpen(false)}
                onApprove={handleApproveBrief}
                brief={currentBrief}
            />
        </div>
    );
}
