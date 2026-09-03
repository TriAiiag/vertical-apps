import { useState, useRef, useEffect } from 'react';
import { Video, Square, Upload, CheckCircle, AlertCircle, Loader2, MapPin } from 'lucide-react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { Preferences } from '@capacitor/preferences';
import { useAuthenticatedFetch } from '../../hooks/useAuthenticatedFetch';

// 🔧 GPS HARDENING (captured from external AI review, 2026-07-28):
// Wake Lock prevents the phone screen from sleeping during GPS capture +
// video recording. Without this, the browser may pause geolocation when
// the screen locks, causing GPS capture to fail silently.
//
// The Wake Lock API is a standard web API (not Capacitor-specific).
// On unsupported browsers (Chrome < 84), the try/catch silently falls back
// to the old behavior — the farmer must keep the screen on manually.
let wakeLock: any = null;

async function acquireWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            wakeLock = await (navigator as any).wakeLock.request('screen');
        }
    } catch (err) {
        // Wake Lock not supported or denied — farmer must keep screen on manually
        console.warn('[GoLive] Wake Lock not available:', err);
    }
}

function releaseWakeLock() {
    if (wakeLock) {
        wakeLock.release();
        wakeLock = null;
    }
}

const GATEWAY_URL = import.meta.env.VITE_GATEWAY_URL;
if (!GATEWAY_URL && import.meta.env.PROD)
    throw new Error('VITE_GATEWAY_URL must be set in production');
const GATEWAY = GATEWAY_URL || 'http://localhost:3000';

interface RecordedClip {
    id: string;
    name: string;
    dataUrl: string;
    size: number;
    uploaded: boolean;
    uploadError?: string;
    gps?: { lat: number; lng: number; accuracy: number } | null;
    gpsVerified: boolean;
}

/**
 * Go Live Screen — Record 30-60 second farm clips and upload to the store.
 *
 * This is the "trust engine" — customers see real farm footage,
 * proving the produce is genuinely natural and chemical-free.
 *
 * Phase 1: Record clip → Upload to Supabase Storage → Show in /store/live
 * Phase 2 (future): Real-time streaming via WebRTC/RTMP
 */
export function GoLiveScreen() {
    const authFetch = useAuthenticatedFetch();
    const [isRecording, setIsRecording] = useState(false);
    const [recordedClips, setRecordedClips] = useState<RecordedClip[]>([]);
    const [recordingTime, setRecordingTime] = useState(0);
    const [isUploading, setIsUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const timerRef = useRef<number | null>(null);

    // Load previously recorded clips from Preferences
    useEffect(() => {
        const loadClips = async () => {
            const { value: saved } = await Preferences.get({ key: 'jayeone_recorded_clips' });
            if (saved) {
                try {
                    setRecordedClips(JSON.parse(saved));
                } catch (err) {
                    console.warn('[GoLive] Failed to parse saved clips:', err);
                }
            }
        };
        loadClips();
    }, []);

    // Save clips to Preferences
    const saveClips = async (clips: RecordedClip[]) => {
        setRecordedClips(clips);
        // Only save metadata (not the dataUrl — too large for storage)
        const metadata = clips.map(c => ({ ...c, dataUrl: '' }));
        await Preferences.set({ key: 'jayeone_recorded_clips', value: JSON.stringify(metadata) });
    };

    // Recording timer
    useEffect(() => {
        if (isRecording) {
            timerRef.current = window.setInterval(() => {
                setRecordingTime(t => {
                    if (t >= 60) {
                        // Auto-stop at 60 seconds
                        stopRecording();
                        return 60;
                    }
                    return t + 1;
                });
            }, 1000);
        } else {
            if (timerRef.current) {
                clearInterval(timerRef.current);
                timerRef.current = null;
            }
            setRecordingTime(0);
        }
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [isRecording]);

    const startRecording = async () => {
        setError(null);
        try {
            // 🔧 GPS HARDENING: Acquire Wake Lock BEFORE GPS capture to prevent
            // screen from sleeping (which would pause geolocation on mobile browsers)
            await acquireWakeLock();

            // 🔒 Capture GPS location BEFORE recording for trust verification
            let gps: { lat: number; lng: number; accuracy: number } | null = null;
            try {
                // 🔒 FEATURE #2 FIX: Trust-sensitive GPS options.
                // maximumAge: 0 (was 30000 — accepted 30s-old GPS, farmer could
                //   lock GPS at home, drive elsewhere, "record" with stale fix)
                // timeout: 15000 (was 8000 — too short for rural cold-start)
                const position = await Geolocation.getCurrentPosition({
                    enableHighAccuracy: true,
                    timeout: 15000,
                    maximumAge: 0,
                });
                gps = {
                    lat: position.coords.latitude,
                    lng: position.coords.longitude,
                    accuracy: position.coords.accuracy,
                };
            } catch (gpsErr) {
                // GPS denied or unavailable — clip still records, but not GPS-verified
                console.warn('[GoLive] GPS capture failed:', gpsErr);
            }

            // Use Capacitor Camera to record video
            const video = await Camera.getPhoto({
                quality: 60,
                allowEditing: false,
                resultType: CameraResultType.Base64,
                source: CameraSource.Camera,
                saveToGallery: true,
                promptLabelHeader: 'ఫామ్ వీడియో',
                promptLabelPhoto: 'ఫోటో',
                promptLabelPicture: 'వీడియో తీయండి',
            });

            // Capacitor Camera returns a photo, not a video.
            // For Phase 1, we use the photo as a "clip" (image with context).
            // Phase 2 will use @capacitor-community/camera-preview for actual video.

            const base64Data = `data:image/jpeg;base64,${video.base64String}`;
            const size = Math.round((video.base64String?.length || 0) * 0.75);

            const newClip: RecordedClip = {
                id: `clip_${Date.now()}`,
                name: `Farm Clip ${new Date().toLocaleString('en-IN')}`,
                dataUrl: base64Data,
                size,
                uploaded: false,
                gps,
                // 🔒 FEATURE #2 FIX: gpsVerified now checks accuracy threshold.
                // Previously: gps !== null (lie — "phone returned a coordinate")
                // Now: GPS captured AND accuracy ≤ 100m (actually verified)
                gpsVerified: gps !== null && gps.accuracy != null && gps.accuracy <= 100,
            };

            const updated = [newClip, ...recordedClips].slice(0, 10); // Keep last 10
            saveClips(updated);
            setIsRecording(false);

            // Auto-upload
            uploadClip(newClip);
        } catch (err: any) {
            if (err?.message?.includes('cancelled') || err?.message?.includes('User denied')) {
                // User cancelled — not an error
                setIsRecording(false);
                return;
            }
            setError('వీడియో తీయలేకపోయాము. మళ్లీ ప్రయత్నించండి. (Could not record. Try again.)');
            setIsRecording(false);
        }
    };

    const stopRecording = () => {
        setIsRecording(false);
        // 🔧 GPS HARDENING: Release Wake Lock when recording stops
        // (allows screen to sleep normally again, saves battery)
        releaseWakeLock();
    };

    const uploadClip = async (clip: RecordedClip) => {
        setIsUploading(true);
        setError(null);

        try {
            // 🔐 SECURITY FIX (F-1): Use useAuthenticatedFetch instead of raw fetch.
            // This auto-attaches the Authorization: Bearer header from storage.
            const response = await authFetch(`${GATEWAY}/api/farm/upload-clip`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    clipId: clip.id,
                    clipName: clip.name,
                    clipData: clip.dataUrl,
                    gps: clip.gps,
                    gpsVerified: clip.gpsVerified,
                    recordedAt: new Date().toISOString(),
                }),
            });

            if (!response.ok) {
                throw new Error(`Upload failed: ${response.status}`);
            }

            // Mark as uploaded
            const updated = recordedClips.map(c =>
                c.id === clip.id ? { ...c, uploaded: true } : c
            );
            saveClips(updated);
        } catch (err: any) {
            // Mark with error — farmer can retry later
            const updated = recordedClips.map(c =>
                c.id === clip.id ? { ...c, uploadError: err.message } : c
            );
            saveClips(updated);
            setError('అప్‌లోడ్ విఫలమైంది. ఆఫ్‌లైన్‌లో భద్రపరచబడింది. (Upload failed. Saved offline.)');
        } finally {
            setIsUploading(false);
        }
    };

    const formatSize = (bytes: number) => {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    };

    const formatTime = (seconds: number) => {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    };

    return (
        <div className="px-4 py-6 space-y-4">
            {/* Header */}
            <div className="card-hero bg-gradient-to-br from-emerald-50 to-white">
                <div className="flex items-center gap-3 mb-2">
                    <div className="w-12 h-12 rounded-xl bg-emerald-500 flex items-center justify-center">
                        <Video size={24} className="text-white" />
                    </div>
                    <div>
                        <h2 className="text-ink font-bold text-lg">ఫామ్‌ను చూపండి</h2>
                        <p className="text-ink-muted text-xs">Show your farm to customers</p>
                    </div>
                </div>
                <p className="text-ink-light text-sm leading-relaxed">
                    మీ పొలం నుండి వీడియో తీయండి. కస్టమర్లు మీ సహజ వ్యవసాయం చూస్తారు.
                    <br />
                    <span className="text-ink-muted text-xs">
                        Record a clip from your farm. Customers see your natural farming.
                    </span>
                </p>
            </div>

            {/* Record Button */}
            <div className="flex flex-col items-center gap-3 py-4">
                {!isRecording ? (
                    <button
                        onClick={startRecording}
                        disabled={isUploading}
                        className="btn btn-primary w-full max-w-xs py-4 text-base"
                    >
                        <Video size={20} />
                        వీడియో తీయండి (Record Clip)
                    </button>
                ) : (
                    <button
                        onClick={stopRecording}
                        className="btn w-full max-w-xs py-4 text-base bg-alert-red text-white"
                    >
                        <Square size={20} />
                        ఆపండి ({formatTime(recordingTime)})
                    </button>
                )}

                {isUploading && (
                    <div className="flex items-center gap-2 text-emerald-600 text-sm">
                        <Loader2 size={16} className="animate-spin" />
                        అప్‌లోడ్ అవుతోంది... (Uploading...)
                    </div>
                )}

                {error && (
                    <div className="flex items-center gap-2 text-alert-red text-sm bg-red-50 px-3 py-2 rounded-lg">
                        <AlertCircle size={16} />
                        {error}
                    </div>
                )}
            </div>

            {/* Recorded Clips */}
            {recordedClips.length > 0 && (
                <div className="space-y-2">
                    <h3 className="text-ink font-semibold text-sm px-1">
                        మీ క్లిప్‌లు (Your Clips)
                    </h3>
                    {recordedClips.map((clip) => (
                        <div key={clip.id} className="card flex items-center gap-3">
                            {/* Thumbnail */}
                            {clip.dataUrl && (
                                <img
                                    src={clip.dataUrl}
                                    alt={clip.name}
                                    className="w-16 h-16 rounded-lg object-cover flex-shrink-0"
                                />
                            )}

                            {/* Info */}
                            <div className="flex-1 min-w-0">
                                <p className="text-ink text-sm font-medium truncate">{clip.name}</p>
                                <p className="text-ink-muted text-xs">{formatSize(clip.size)}</p>
                                {clip.gpsVerified && clip.gps && (
                                    <p className="text-emerald-600 text-[10px] flex items-center gap-1 mt-0.5">
                                        <MapPin size={10} />
                                        ఆన్‌లైన్ ధృవీకరించబడింది (Location verified ✓)
                                    </p>
                                )}
                                {!clip.gpsVerified && (
                                    <p className="text-amber-600 text-[10px] flex items-center gap-1 mt-0.5">
                                        <MapPin size={10} />
                                        లొకేషన్ నిరూపించబడలేదు (Location not verified)
                                    </p>
                                )}
                            </div>

                            {/* Status */}
                            <div className="flex-shrink-0">
                                {clip.uploaded ? (
                                    <div className="flex items-center gap-1 text-emerald-600">
                                        <CheckCircle size={16} />
                                        <span className="text-xs">అప్‌లోడ్</span>
                                    </div>
                                ) : clip.uploadError ? (
                                    <button
                                        onClick={() => uploadClip(clip)}
                                        className="flex items-center gap-1 text-amber-600"
                                    >
                                        <Upload size={16} />
                                        <span className="text-xs">మళ్లీ</span>
                                    </button>
                                ) : (
                                    <div className="flex items-center gap-1 text-ink-muted">
                                        <Loader2 size={16} className="animate-spin" />
                                        <span className="text-xs">వేచి</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Empty state */}
            {recordedClips.length === 0 && !isRecording && (
                <div className="text-center py-12">
                    <div className="w-16 h-16 mx-auto rounded-full bg-cream-200 flex items-center justify-center mb-3">
                        <Video size={24} className="text-ink-muted" />
                    </div>
                    <p className="text-ink-muted text-sm">
                        ఇంకా క్లిప్‌లు లేవు. మీ ఫామ్‌ను చూపడం ప్రారంభించండి!
                    </p>
                    <p className="text-ink-muted text-xs mt-1">
                        No clips yet. Start showing your farm!
                    </p>
                </div>
            )}
        </div>
    );
}
