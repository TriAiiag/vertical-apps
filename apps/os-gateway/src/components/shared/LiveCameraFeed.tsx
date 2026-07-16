'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Camera as CameraIcon, Video, CheckCircle, ArrowLeft, RotateCcw, Send, Play, Square, Info } from 'lucide-react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import * as idb from 'idb-keyval';
import toast, { Toaster } from 'react-hot-toast';
import { HarvestPayload, SCOUTING_LOCALES } from '@jayeone/shared-logic';

const LOCALES = SCOUTING_LOCALES;

export default function LiveCameraFeed() {
    // --- UI State ---
    const [language, setLanguage] = useState('en-IN');
    const [path, setPath] = useState<'PHOTO' | 'VIDEO' | null>(null);
    const [currentStep, setCurrentStep] = useState(0);
    const [capturedPhotos, setCapturedPhotos] = useState<string[]>([]);
    const [isRecording, setIsRecording] = useState(false);
    const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
    const [isSyncing, setIsSyncing] = useState(false);
    const [cropName, setCropName] = useState("Tomato_A");
    const [showPermissionWarning, setShowPermissionWarning] = useState(false);

    // --- Hardening State ---
    const [farmerId, setFarmerId] = useState<string | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const videoStreamRef = useRef<MediaStream | null>(null);

    // 🛡️ STREAM 1 HARDENING: Wrap handleVaultSync in useCallback
    const handleVaultSync = useCallback(async (payload?: HarvestPayload) => {
        setIsSyncing(true);
        try {
            const vault: HarvestPayload[] = await idb.get('jayeone_vault') || [];
            const toSync = payload ? [payload] : vault.filter(v => v.status === 'captured');

            for (const item of toSync) {
                const response = await fetch('/api/arbiter', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        images: item.images,
                        lat: item.lat,
                        lng: item.lng,
                        crop_name: item.cropName,
                        farmer_profile: { farmer_id: farmerId ?? "unregistered" }
                    })
                });

                if (response.ok) {
                    item.status = 'synced';
                    // Update IDB
                    const updatedVault = (await idb.get<HarvestPayload[]>('jayeone_vault') || [])
                        .map(v => v.id === item.id ? { ...v, status: 'synced' as const } : v);
                    await idb.set('jayeone_vault', updatedVault);
                }
            }
        } catch (e) {
            console.error("[VaultSync] Fail:", e);
        } finally {
            setIsSyncing(false);
        }
    }, [farmerId]);

    useEffect(() => {
        setFarmerId(localStorage.getItem('jayeone_farmer_id'));
        setLanguage(localStorage.getItem('jayeone_farmer_lang') || 'en-IN');
    }, []);

    const t = LOCALES[language] || LOCALES['en-IN'];
    const GUIDED_STEPS = t.steps;

    // --- Path A: Guided Photo Logic ---
    const takePhoto = async () => {
        try {
            const image = await Camera.getPhoto({
                quality: 80,
                allowEditing: false,
                resultType: CameraResultType.Base64,
                source: CameraSource.Camera
            });

            if (image.base64String) {
                const newPhotos = [...capturedPhotos, image.base64String];
                setCapturedPhotos(newPhotos);
                if (currentStep < 3) {
                    setCurrentStep(prev => prev + 1);
                }
            }
        } catch (e) {
            console.error("Camera fail:", e);
            setShowPermissionWarning(true);
        }
    };

    // --- Path B: 15s Video Preview ---
    const startRecording = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
            videoStreamRef.current = stream;
            const recorder = new MediaRecorder(stream);
            mediaRecorderRef.current = recorder;
            const chunks: Blob[] = [];

            recorder.ondataavailable = (e) => chunks.push(e.data);
            recorder.onstop = async () => {
                const blob = new Blob(chunks, { type: 'video/mp4' });
                setVideoBlob(blob);
                
                // --- 🛡️ REAL-TIME FRAME EXTRACTION ---
                // We create a temporary hidden video element to seek through the recorded buffer
                const videoUrl = URL.createObjectURL(blob);
                const tempVideo = document.createElement('video');
                tempVideo.src = videoUrl;
                tempVideo.muted = true;
                
                await new Promise((resolve) => {
                    tempVideo.onloadedmetadata = () => {
                        tempVideo.onseeked = resolve;
                        resolve(null);
                    };
                });

                const duration = tempVideo.duration || 15;
                const timestamps = [1, duration / 3, (duration / 3) * 2, duration - 1];
                const extracted: string[] = [];
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');

                for (const time of timestamps) {
                    tempVideo.currentTime = time;
                    await new Promise(r => setTimeout(r, 200)); // Wait for seek
                    canvas.width = tempVideo.videoWidth;
                    canvas.height = tempVideo.videoHeight;
                    ctx?.drawImage(tempVideo, 0, 0);
                    extracted.push(canvas.toDataURL('image/jpeg', 0.8).split(',')[1]);
                }

                setCapturedPhotos(extracted);
                URL.revokeObjectURL(videoUrl);
                // ✅ Batch 1: Non-blocking success notification replaces browser console.warn()
                toast.success(t.extracted, { duration: 4000, position: 'top-center' });
            };

            recorder.start();
            setIsRecording(true);
            setTimeout(() => {
                if (recorder.state === 'recording') {
                    recorder.stop();
                    setIsRecording(false);
                    stream.getTracks().forEach(t => t.stop());
                }
            }, 15000);
        } catch (e) {
            console.error("Video fail:", e);
        }
    };

    const handleSubmit = async () => {
        let lat = 0, lng = 0;
        try {
            const pos = await Geolocation.getCurrentPosition();
            lat = pos.coords.latitude;
            lng = pos.coords.longitude;
        } catch (e) { console.warn('[LiveCameraFeed] GPS unavailable, defaulting to (0,0):', e); }

        const payload: HarvestPayload = {
            id: crypto.randomUUID(),
            timestamp: Date.now(),
            images: capturedPhotos, // If video, we'd put extracted frames here
            notes: "Guided scanning path",
            lat,
            lng,
            cropName,
            status: 'captured'
        };

        const vault = await idb.get<HarvestPayload[]>('jayeone_vault') || [];
        vault.push(payload);
        await idb.set('jayeone_vault', vault);
        handleVaultSync(payload);
        setPath(null);
        setCapturedPhotos([]);
        setCurrentStep(0);
    };

    if (!path) {
        return (
            <div className="h-screen bg-black flex flex-col items-center justify-center p-8 gap-6">
                <div className="text-center mb-8">
                    <h1 className="text-white text-3xl font-bold tracking-tight">{t.selectPath}</h1>
                    <p className="text-neutral-500 mt-2">{t.howScan}</p>
                </div>
                <button 
                    onClick={() => setPath('PHOTO')}
                    className="w-full bg-emerald-500/10 border border-emerald-500/20 rounded-3xl p-8 flex items-center gap-6 group hover:bg-emerald-500/20 transition-all"
                >
                    <div className="w-16 h-16 rounded-2xl bg-emerald-500 flex items-center justify-center">
                        <CameraIcon size={32} className="text-black" />
                    </div>
                    <div className="text-left">
                        <p className="text-white font-bold text-lg">{t.guidedPhotos}</p>
                        <p className="text-emerald-500/60 text-sm">{t.stepByStep}</p>
                    </div>
                </button>
                <button 
                    onClick={() => setPath('VIDEO')}
                    className="w-full bg-violet-500/10 border border-violet-500/20 rounded-3xl p-8 flex items-center gap-6 group hover:bg-violet-500/20 transition-all"
                >
                    <div className="w-16 h-16 rounded-2xl bg-violet-500 flex items-center justify-center">
                        <Video size={32} className="text-black" />
                    </div>
                    <div className="text-left">
                        <p className="text-white font-bold text-lg">{t.quickVideo}</p>
                        <p className="text-violet-500/60 text-sm">{t.quickScan}</p>
                    </div>
                </button>
            </div>
        );
    }

    if (path === 'PHOTO') {
        const step = GUIDED_STEPS[currentStep];
        return (
            <div className="h-screen bg-black text-white relative flex flex-col">
                <header className="p-6 flex justify-between items-center border-b border-white/10">
                    <button onClick={() => setPath(null)}><ArrowLeft size={24} /></button>
                    <div className="text-center">
                        <p className="text-[10px] text-emerald-500 uppercase font-black tracking-widest">{t.step} {currentStep + 1} {t.of} 4</p>
                        <h2 className="text-sm font-bold">{step.title}</h2>
                    </div>
                    <div className="w-6" />
                </header>

                <div className="flex-1 flex flex-col items-center justify-center p-8 gap-4">
                    <div className="text-center">
                        <span className="text-6xl mb-4 block">{step.icon}</span>
                        <p className="text-2xl font-bold mb-1">{step.subtitle}</p>
                        <p className="text-neutral-500 text-sm">{t.pointAffected}</p>
                    </div>
                </div>

                <div className="p-12 flex flex-col items-center gap-6">
                    <button 
                        onClick={takePhoto}
                        className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center group active:scale-95 transition-transform"
                    >
                        <div className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center">
                            <CameraIcon size={32} className="text-black" />
                        </div>
                    </button>
                    
                    {capturedPhotos.length >= 3 && (
                        <button 
                            onClick={handleSubmit}
                            className="w-full bg-emerald-500 text-black font-black py-4 rounded-2xl flex items-center justify-center gap-2"
                        >
                            <Send size={18} /> {t.submit}
                        </button>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="h-screen bg-black flex flex-col text-white items-center justify-center p-8 text-center">
            <Toaster />
            <header className="absolute top-0 w-full p-6 flex justify-between items-center">
                <button onClick={() => setPath(null)}><ArrowLeft size={24} /></button>
                <div className="flex items-center gap-2 bg-red-500/20 px-3 py-1 rounded-full">
                    <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-[10px] font-bold uppercase tracking-widest">{t.liveRecorder}</span>
                </div>
                <div className="w-6" />
            </header>

            <div className="flex-1 flex flex-col justify-center">
                <h3 className="text-2xl font-bold mb-2">{t.record15}</h3>
                <p className="text-neutral-500 text-sm px-8">{t.startLeaf}</p>
                <p className="text-violet-400 font-bold mt-2">{t.dontRush}</p>
            </div>

            <div className="p-12">
                {!isRecording && !videoBlob && (
                    <button onClick={startRecording} className="w-20 h-20 rounded-full border-4 border-violet-500 flex items-center justify-center">
                        <Play size={32} className="text-violet-500 fill-violet-500" />
                    </button>
                )}
                {isRecording && (
                    <div className="w-20 h-20 rounded-full border-4 border-red-500 flex items-center justify-center animate-pulse">
                        <Square size={32} className="text-red-500 fill-red-500" />
                    </div>
                )}
                {videoBlob && (
                    <div className="flex flex-col gap-4">
                        <button onClick={handleSubmit} className="bg-violet-500 text-white px-8 py-4 rounded-2xl font-bold flex items-center gap-2">
                             <Send size={18} /> {t.processVideo}
                        </button>
                        <button onClick={() => {setVideoBlob(null); setCapturedPhotos([]);}} className="text-neutral-500 text-xs flex items-center gap-1 mx-auto">
                            <RotateCcw size={12} /> {t.recordAgain}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
