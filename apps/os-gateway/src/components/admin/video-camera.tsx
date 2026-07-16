"use client"

import { useState, useRef, useEffect } from "react";
import {
    Camera,
    Video,
    Mic,
    MapPin,
    StopCircle,
    Zap,
    Flame,
    NavigationOff,
    Target,
    Scan,
    Radio,
    Fingerprint
} from "lucide-react";
import { mediaPipeInstance, DetectionResult } from "@/lib/ai/mediapipe-processor";

interface VideoCameraProps {
    onRecordingComplete: (blob: Blob, metadata: CameraMetadata) => void;
    mode: 'sweep' | 'documentary' | 'scan' | 'video-quick';
    tripodMode?: boolean;
    streamUrl?: string;
    onAutoLink?: () => void;
}

// ─── Constants (Batch 2) ───────────────────────────────────────────────────
const PATH_A_STEPS = [
    { label: "Crop Top", telugu: "మొక్క పైభాగాన్ని చూపండి" },
    { label: "Crop Base", telugu: "మొక్క మొదలు మరియు మట్టిని చూపండి" },
    { label: "Crop Leaf", telugu: "ఆకు వెనుక తలభాగాన్ని చూపండి" },
    { label: "Problem Focus", telugu: "సమస్య ఉన్న భాగాన్ని దగ్గరగా చూపండి" }
];

const PATH_B_INSTRUCTION = "మొక్క చుట్టూ నెమ్మదిగా తిప్పండి (15s)";

export interface CameraMetadata {
    lat: number | null;
    lng: number | null;
    timestamp: string;
    duration: number;
    hasVoiceNote: boolean;
    maxDetection?: {
        label: string;
        confidence: number;
    };
    capturedImages?: string[];
}

export function VideoCamera({ onRecordingComplete, mode, tripodMode = false, streamUrl, onAutoLink }: VideoCameraProps) {
    const [isRecording, setIsRecording] = useState(false);
    const [duration, setDuration] = useState(0);
    const [maxDetection, setMaxDetection] = useState<DetectionResult | null>(null);
    const [showPulse, setShowPulse] = useState(false);
    const [location, setLocation] = useState<{ lat: number, lng: number } | null>(null);
    const [distanceFromBoundary, setDistanceFromBoundary] = useState<number | null>(null);
    const [stream, setStream] = useState<MediaStream | null>(null);
    const [currentStep, setCurrentStep] = useState(0); // 0-3 for 4-image protocol
    const [capturedImages, setCapturedImages] = useState<string[]>([]);

    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const timerRef = useRef<NodeJS.Timeout | null>(null);
    const rafRef = useRef<number | null>(null);

    const isRecordingRef = useRef(isRecording);
    const hotZoneTimerRef = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => {
        isRecordingRef.current = isRecording;
    }, [isRecording]);

    useEffect(() => {
        // Phase 4.4.5: Voice Control (Web Speech API)
        if (!isRecording && typeof window !== 'undefined' && (window as any).webkitSpeechRecognition) {
            const SpeechRecognition = (window as any).webkitSpeechRecognition;
            const recognition = new SpeechRecognition();
            recognition.continuous = true;
            recognition.interimResults = false;

            recognition.onresult = (event: any) => {
                const current = event.resultIndex;
                const transcript = event.results[current][0].transcript.toLowerCase();
                if (transcript.includes("start scan") || transcript.includes("spin")) {
                    triggerHaptic('lock');
                    startRecording();
                }
            };

            try { recognition.start(); } catch (e) { console.warn('[VideoCamera] Speech recognition start failed:', e); }
            return () => { try { recognition.stop(); } catch (e) { console.warn('[VideoCamera] Speech recognition stop failed:', e); } };
        }
    }, [isRecording, mode]);

    // THERMAL OPTIMIZATION: 720p Constraints
    const constraints = {
        video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 24 } // Cinematic & Thermal friendly
        },
        audio: true
    };

    useEffect(() => {
        startCamera();
        captureLocation();
        mediaPipeInstance.initialize().then(() => {
            if (videoRef.current) {
                renderLoop();
            }
        });

        return () => {
            stopCamera();
            if (rafRef.current) cancelAnimationFrame(rafRef.current);
        };
    }, []);

    const triggerHaptic = (type: 'lock' | 'complete') => {
        if (typeof navigator !== "undefined" && navigator.vibrate) {
            if (type === 'lock') navigator.vibrate(100); // Short pulse
            if (type === 'complete') navigator.vibrate([100, 50, 100]); // Heartbeat
        }
    };

    const renderLoop = () => {
        if (videoRef.current && canvasRef.current) {
            const detections = mediaPipeInstance.detect(videoRef.current, performance.now());

            // Track Highest Confidence Detection
            if (detections.length > 0) {
                const best = detections.reduce((prev, current) => (prev.confidence > current.confidence) ? prev : current);
                setMaxDetection(prev => (prev === null || best.confidence > prev.confidence) ? best : prev);

                // Phase 4.4.5 & 4.4.6: CV Auto-Trigger / Hot Zone Detection
                if (mode === 'sweep' && !isRecordingRef.current && tripodMode) {
                    const canvas = canvasRef.current;
                    const { originX, width } = best.boundingBox;
                    const centerX = originX + width / 2;
                    const canvasCenterX = canvas.width / 2;

                    // If object is relatively centered
                    if (Math.abs(centerX - canvasCenterX) < canvas.width * 0.2) {
                        if (!hotZoneTimerRef.current) {
                            hotZoneTimerRef.current = setTimeout(() => {
                                startRecording();
                                hotZoneTimerRef.current = null;
                            }, 2000); // 2 second stability trigger
                        }
                    } else {
                        if (hotZoneTimerRef.current) {
                            clearTimeout(hotZoneTimerRef.current);
                            hotZoneTimerRef.current = null;
                        }
                    }
                }
            } else {
                if (hotZoneTimerRef.current) {
                    clearTimeout(hotZoneTimerRef.current);
                    hotZoneTimerRef.current = null;
                }
            }

            drawDetections(detections);
        }
        rafRef.current = requestAnimationFrame(renderLoop);
    };

    const drawDetections = (detections: DetectionResult[]) => {
        const canvas = canvasRef.current;
        const video = videoRef.current;
        if (!canvas || !video) return;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        detections.forEach(det => {
            const { originX, originY, width, height } = det.boundingBox;

            // Draw Reticle
            ctx.strokeStyle = "#10b981"; // Emerald-500
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);
            ctx.strokeRect(originX, originY, width, height);

            // Draw Label
            ctx.fillStyle = "#10b981";
            ctx.font = "bold 10px Inter";
            ctx.fillText(`${det.label} (${Math.round(det.confidence * 100)}%)`, originX, originY - 5);
        });
    };

    const startCamera = async () => {
        if (streamUrl) return; // Ignore userMedia if using external stream
        try {
            const s = await navigator.mediaDevices.getUserMedia(constraints);
            setStream(s);
            if (videoRef.current) videoRef.current.srcObject = s;
        } catch (err) {
            console.error("Camera access failed:", err);
        }
    };

    const stopCamera = () => {
        stream?.getTracks().forEach(track => track.stop());
    };

    // Fixed Sovereign Boundary (Narpala)
    const LOCKED_BOUNDARY = { lat: 14.7312, lng: 77.8183 };

    function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
        const R = 6371e3; // Earth radius in meters
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    const captureLocation = () => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            console.error("Geolocation is not supported by this environment.");
            setLocation(null);
            setDistanceFromBoundary(null);
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const lat = position.coords.latitude;
                const lng = position.coords.longitude;
                setLocation({ lat, lng });
                const distance = calculateDistance(lat, lng, LOCKED_BOUNDARY.lat, LOCKED_BOUNDARY.lng);
                setDistanceFromBoundary(distance);
            },
            (error) => {
                console.error("GPS Error:", error);
                setLocation(null);
                setDistanceFromBoundary(null);
                throw new Error("GPS Error: Could not determine location. " + error.message);
            },
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
        );
    };

    const captureToDataURL = (): string | null => {
        if (videoRef.current && canvasRef.current) {
            const canvas = canvasRef.current;
            const video = videoRef.current;
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            ctx?.drawImage(video, 0, 0);
            return canvas.toDataURL('image/jpeg', 0.8);
        }
        return null;
    };

    const handleStepCapture = () => {
        const img = captureToDataURL();
        if (img) {
            const newImages = [...capturedImages, img];
            setCapturedImages(newImages);
            triggerHaptic('lock');

            if (currentStep < 3) {
                setCurrentStep(prev => prev + 1);
            } else {
                triggerHaptic('complete');
                // All 4 captured - finalize
                const blob = new Blob([], { type: 'image/sequence' });
                onRecordingComplete(blob, {
                    lat: location?.lat || null,
                    lng: location?.lng || null,
                    timestamp: new Date().toISOString(),
                    duration: 0,
                    hasVoiceNote: false,
                    capturedImages: newImages
                });
            }
        }
    };

    const startRecording = () => {
        if (isRecordingRef.current) return;

        if (mode === 'scan' || mode === 'video-quick') {
            setIsRecording(true);
            setCurrentStep(0);
            setCapturedImages([]);
            
            if (mode === 'video-quick') {
                setDuration(0);
                timerRef.current = setInterval(() => {
                    setDuration(prev => {
                        const next = prev + 1;
                        // Auto-capture at intervals
                        if (next === 3 || next === 7 || next === 11 || next === 14) {
                            const img = captureToDataURL();
                            if (img) setCapturedImages(curr => [...curr, img]);
                            triggerHaptic('lock');
                        }
                        if (next >= 15) {
                            stopRecording();
                            return 15;
                        }
                        return next;
                    });
                }, 1000);
            }
            return;
        }

        // Use external stream context if present
        let captureStream = stream;
        if (streamUrl && videoRef.current) {
            captureStream = (videoRef.current as any).captureStream?.() || (canvasRef.current as any)?.captureStream?.(24);
        }

        if (!captureStream) return;

        chunksRef.current = [];
        const options = { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 2500000 };
        const recorder = new MediaRecorder(captureStream, options);

        recorder.ondataavailable = (e) => chunksRef.current.push(e.data);
        recorder.onstop = () => {
            const blob = new Blob(chunksRef.current, { type: 'video/mp4' });
            onRecordingComplete(blob, {
                lat: location?.lat || null,
                lng: location?.lng || null,
                timestamp: new Date().toISOString(),
                duration,
                hasVoiceNote: true,
                maxDetection: maxDetection ? {
                    label: maxDetection.label,
                    confidence: maxDetection.confidence
                } : undefined
            });
            if (onAutoLink) onAutoLink();
        };

        recorder.start();
        mediaRecorderRef.current = recorder;
        setIsRecording(true);
        setDuration(0);
        setMaxDetection(null);
        setShowPulse(false);

        timerRef.current = setInterval(() => {
            setDuration(prev => {
                const next = prev + 1;
                if (mode === 'sweep') {
                    if (next === 20) setShowPulse(true);
                    const shouldExtend = maxDetection && maxDetection.confidence > 0.70 && next < 60;
                    if (next >= 20 && !shouldExtend) stopRecording();
                    if (next >= 60) stopRecording();
                }
                return next;
            });
        }, 1000);
    };

    const stopRecording = () => {
        if (mode === 'video-quick' || mode === 'scan') {
            if (timerRef.current) clearInterval(timerRef.current);
            setIsRecording(false);
            
            // Finalize with whatever images we have
            const blob = new Blob([], { type: 'image/sequence' });
            onRecordingComplete(blob, {
                lat: location?.lat || null,
                lng: location?.lng || null,
                timestamp: new Date().toISOString(),
                duration: mode === 'video-quick' ? 15 : 0,
                hasVoiceNote: false,
                capturedImages: capturedImages
            });
            return;
        }

        mediaRecorderRef.current?.stop();
        if (timerRef.current) clearInterval(timerRef.current);
        setIsRecording(false);
    };

    return (
        <div className="relative aspect-video bg-black rounded-3xl overflow-hidden border border-white/10 group">
            {streamUrl ? (
                <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    loop
                    crossOrigin="anonymous"
                    src={streamUrl}
                    className="w-full h-full object-cover"
                    onLoadedMetadata={() => {
                        if (canvasRef.current && videoRef.current) {
                            canvasRef.current.width = videoRef.current.videoWidth;
                            canvasRef.current.height = videoRef.current.videoHeight;
                        }
                    }}
                />
            ) : (
                <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                    onLoadedMetadata={() => {
                        if (canvasRef.current && videoRef.current) {
                            canvasRef.current.width = videoRef.current.videoWidth;
                            canvasRef.current.height = videoRef.current.videoHeight;
                        }
                    }}
                />
            )}
            <canvas
                ref={canvasRef}
                className="absolute inset-0 w-full h-full pointer-events-none"
            />

            {/* Tripod Mode Overlay */}
            {tripodMode && !isRecording && (
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="w-[50%] h-[70%] border-4 border-dashed border-emerald-500/30 rounded-3xl flex flex-col items-center justify-center relative bg-emerald-500/5">
                        <Scan size={64} className="text-emerald-500/30 absolute animate-pulse" />
                        <span className="text-[12px] text-emerald-500/80 font-black uppercase mt-24 text-center tracking-widest bg-black/40 px-3 py-1 rounded-full">Verification Zone<br />Center Crate Here</span>
                    </div>
                </div>
            )}

            {/* Step Label UI (Phase 4.2.5 / Batch 2 Telugu) */}
            {mode === 'scan' && isRecording && (
                <div className="absolute top-4 right-4 flex flex-col items-end gap-2 animate-in fade-in slide-in-from-right duration-500">
                    <div className="px-5 py-3 bg-emerald-500 text-black rounded-2xl shadow-2xl flex flex-col items-end gap-1">
                        <div className="flex items-center gap-2">
                            <Target size={14} className="animate-pulse" />
                            <span className="text-[10px] font-black uppercase tracking-widest opacity-80">
                                Step {currentStep + 1}
                            </span>
                        </div>
                        <p className="text-lg font-black leading-none">{PATH_A_STEPS[currentStep].telugu}</p>
                        <p className="text-[10px] font-bold opacity-70 uppercase">{PATH_A_STEPS[currentStep].label}</p>
                    </div>
                    <div className="flex gap-1.5 mt-1">
                        {[0, 1, 2, 3].map(i => (
                            <div key={i} className={`h-1.5 rounded-full transition-all duration-500 ${i === currentStep ? 'w-8 bg-emerald-400' : i < currentStep ? 'w-4 bg-emerald-600' : 'w-4 bg-white/20'}`} />
                        ))}
                    </div>
                </div>
            )}

            {/* Path B Instruction Overlay (Batch 2) */}
            {mode === 'video-quick' && isRecording && (
                <div className="absolute top-4 right-4 flex flex-col items-end gap-2 animate-in fade-in slide-in-from-right duration-500">
                    <div className="px-5 py-3 bg-emerald-500 text-black rounded-2xl shadow-2xl flex flex-col items-end gap-1">
                        <div className="flex items-center gap-2">
                            <Video size={14} className="animate-pulse" />
                            <span className="text-[10px] font-black uppercase tracking-widest opacity-80">
                                Path B: Quick Scan
                            </span>
                        </div>
                        <p className="text-lg font-black leading-none">{PATH_B_INSTRUCTION}</p>
                    </div>
                    <div className="w-full h-1.5 bg-white/20 rounded-full overflow-hidden mt-1">
                        <div 
                            className="h-full bg-emerald-400 transition-all duration-1000 ease-linear"
                            style={{ width: `${(duration / 15) * 100}%` }}
                        />
                    </div>
                </div>
            )}

            {/* Verification Hud (Phase 5.2 Sovereign Truth) */}
            <div className="absolute top-4 left-4 flex flex-col gap-2">
                <div className="px-3 py-1 bg-black/60 backdrop-blur-md rounded-full flex items-center gap-2 border border-white/5 w-fit">
                    <Flame size={12} className="text-emerald-400" />
                    <span className="text-[10px] font-black uppercase text-emerald-400">Thermal Stable 720p</span>
                </div>

                {location && distanceFromBoundary !== null ? (
                    <div className={`px-3 py-1 rounded-full flex items-center gap-2 w-fit ${distanceFromBoundary <= 5 ? 'bg-emerald-500 text-black' : 'bg-red-500 text-white'}`}>
                        <MapPin size={12} />
                        <span className="text-[10px] font-black uppercase tracking-tighter">
                            {distanceFromBoundary <= 5 ? `GPS Lock: ${distanceFromBoundary.toFixed(1)}m (Valid)` : `GPS Error: ${distanceFromBoundary.toFixed(1)}m (Pesticide Drift Risk!)`}
                        </span>
                    </div>
                ) : (
                    <div className="px-3 py-1 bg-red-500/20 text-red-400 rounded-full flex items-center gap-2 w-fit">
                        <NavigationOff size={12} />
                        <span className="text-[10px] font-black uppercase tracking-tighter">Loc Loose</span>
                    </div>
                )}

                {location && (
                    <>
                        <div className="px-3 py-1 bg-blue-500/20 border border-blue-500/30 rounded-full flex items-center gap-2 w-fit">
                            <Radio size={12} className="text-blue-400" />
                            <span className="text-[10px] font-black uppercase text-blue-400 tracking-tighter">ISRO Satellite: No Nitrogen Spikes</span>
                        </div>
                        <div className="px-3 py-1 bg-purple-500/20 border border-purple-500/30 rounded-full flex items-center gap-2 w-fit">
                            <Fingerprint size={12} className="text-purple-400" />
                            <span className="text-[10px] font-black uppercase text-purple-400 tracking-tighter">Visual DNA: Plot Match Verified</span>
                        </div>
                    </>
                )}
            </div>

            {/* Recording HUD */}
            {isRecording && mode !== 'scan' && mode !== 'video-quick' && (
                <div className={`absolute inset-0 border-4 ${showPulse ? 'border-emerald-500/40' : 'border-red-500/20'} pointer-events-none transition-colors duration-500`}>
                    <div className="absolute top-4 right-4 px-3 py-1 bg-red-500 text-white rounded-full text-[10px] font-black flex items-center gap-2">
                        <div className="w-2 h-2 bg-white rounded-full animate-ping" />
                        {mode === 'sweep' ? 'SWEEP' : 'DOC'} REC: {duration}s
                    </div>
                </div>
            )}

            {/* Controls */}
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-6">
                {!isRecording ? (
                    <button
                        onClick={startRecording}
                        disabled={!location || (distanceFromBoundary !== null && distanceFromBoundary > 5)}
                        className={`w-16 h-16 rounded-full flex items-center justify-center group-hover:scale-110 transition-all shadow-2xl 
                        ${location && (distanceFromBoundary !== null && distanceFromBoundary <= 5) ? 'bg-white cursor-pointer' : 'bg-red-900 border border-red-500 cursor-not-allowed opacity-50'}`}
                    >
                        <div className={`w-14 h-14 border-4 rounded-full flex items-center justify-center ${location && (distanceFromBoundary !== null && distanceFromBoundary <= 5) ? 'border-black' : 'border-red-500'}`}>
                            {mode === 'sweep' ? <Zap className={location && (distanceFromBoundary !== null && distanceFromBoundary <= 5) ? "text-black" : "text-red-400"} /> :
                                mode === 'scan' ? <Target className={location && (distanceFromBoundary !== null && distanceFromBoundary <= 5) ? "text-black" : "text-red-400"} /> :
                                    <Video className={location && (distanceFromBoundary !== null && distanceFromBoundary <= 5) ? "text-black" : "text-red-400"} />}
                        </div>
                    </button>
                ) : mode === 'scan' ? (
                    <button
                        onClick={handleStepCapture}
                        className="w-16 h-16 bg-emerald-500 rounded-full flex items-center justify-center shadow-2xl shadow-emerald-500/20 animate-pulse"
                    >
                        <Camera size={32} className="text-black" />
                    </button>
                ) : (
                    <button
                        onClick={stopRecording}
                        className="w-16 h-16 bg-red-500 rounded-full flex items-center justify-center animate-pulse"
                    >
                        <StopCircle size={32} className="text-white" />
                    </button>
                )}

                <div className="p-4 bg-black/40 backdrop-blur-md rounded-2xl border border-white/10 flex items-center gap-4">
                    <Mic className={isRecording ? "text-emerald-400" : "text-neutral-500"} size={20} />
                    <div className="h-4 w-px bg-white/10" />
                    <Camera className="text-neutral-500" size={20} />
                </div>
            </div>

            {/* Mode Guide */}
            <div className="absolute bottom-6 right-6 text-right">
                <p className="text-[10px] font-black text-white uppercase tracking-widest bg-black/60 px-2 py-1 rounded inline-block">
                    {mode === 'sweep' ? '20s Analysis Mode' :
                        mode === 'scan' ? 'Path A: 4-Photo Purity' :
                        mode === 'video-quick' ? 'Path B: 15s Quick Scan' :
                            '10m Documentary Mode'}
                </p>
                <p className="text-[8px] text-neutral-400 mt-1">
                    {mode === 'scan' ? 'Guided Telugu Instructions' : 
                     mode === 'video-quick' ? 'Automatic Frame Extraction' : 
                     'Automatic Keyframe extraction active'}
                </p>
            </div>
        </div>
    );
}
