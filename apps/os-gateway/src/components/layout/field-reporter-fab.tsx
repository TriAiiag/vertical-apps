'use client';

import { useState, useEffect, useCallback } from "react";
import { MessageSquarePlus, X, Send, WifiOff, CloudCog, Mic, Loader2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { useWeather } from "@/lib/providers/WeatherProvider";
import * as idb from 'idb-keyval';

export function FieldReporterFAB() {
    const [isOpen, setIsOpen] = useState(false);
    const [note, setNote] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [pendingCount, setPendingCount] = useState(0);
    const [isOnline, setIsOnline] = useState(true);
    const [isRecording, setIsRecording] = useState(false);
    const [isTranslating, setIsTranslating] = useState(false);
    const [severity, setSeverity] = useState<'low'|'medium'|'high'|'critical'>('medium');
    const pathname = usePathname();
    const { weather } = useWeather();

    // Check online status and pending records on mount
    useEffect(() => {
        setIsOnline(navigator.onLine);
        
        const checkPending = async () => {
            const pending = await idb.get<any[]>('jayeone_pending_reports') || [];
            setPendingCount(pending.length);
        };

        const handleOnline = () => {
            setIsOnline(true);
            syncOfflineReports();
        };
        const handleOffline = () => setIsOnline(false);

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        checkPending();

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    const syncOfflineReports = useCallback(async () => {
        const pending = await idb.get<any[]>('jayeone_pending_reports') || [];
        if (pending.length === 0) return;

        console.warn(`📡 [Jayeone OS]: Found ${pending.length} field observations in Vault. Syncing to Cloud...`);
        const supabase = getSupabaseBrowserClient();
        
        const { error } = await supabase
            .from('field_observations')
            .insert(pending.map(({ id, ...rest }) => rest)); // Let DB handle IDs

        if (!error) {
            await idb.del('jayeone_pending_reports');
            setPendingCount(0);
            console.warn("✅ [Jayeone OS]: Field observations synced successfully.");
        } else {
            console.error("❌ [Jayeone OS]: Sync failed:", error);
        }
    }, []);

    const saveReport = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!note.trim()) return;

        setIsSaving(true);
        
        // Capture GPS
        let lat = null, lng = null;
        try {
            const pos = await new Promise<GeolocationPosition>((res, rej) => 
                navigator.geolocation.getCurrentPosition(res, rej, { timeout: 5000 })
            );
            lat = pos.coords.latitude;
            lng = pos.coords.longitude;
        } catch (e) {
            console.warn("GPS timeout or permission denied during field report.");
        }

        const report = {
            note,
            ui_route: pathname,
            active_model_id: "GEMINI_FLASH_1.5",
            weather_context: weather ? JSON.stringify(weather) : null,
            lat,
            lng,
            severity
        };

        if (isOnline) {
            try {
                const supabase = getSupabaseBrowserClient();
                const { error } = await supabase
                    .from('field_observations')
                    .insert([report]);
                
                if (error) throw error;
                
                setNote("");
                setIsOpen(false);
            } catch (err) {
                console.error("Direct push failed, moving to Vault.");
                await saveOffline(report);
            }
        } else {
            await saveOffline(report);
            setNote("");
            setIsOpen(false);
        }
        setIsSaving(false);
    };

    const saveOffline = async (report: any) => {
        const pending = await idb.get<any[]>('jayeone_pending_reports') || [];
        pending.push({ ...report, id: Date.now().toString() });
        await idb.set('jayeone_pending_reports', pending);
        setPendingCount(pending.length);
    };

    if (process.env.NODE_ENV !== 'development' && typeof window !== 'undefined' && !window.location.href.includes('sim=true')) {
        return null;
    }

    return (
        <div className="fixed bottom-24 right-6 z-[100] flex flex-col items-end gap-4">
            {isOpen && (
                <div className="bg-neutral-900 border border-white/10 p-4 rounded-2xl w-72 shadow-2xl animate-in slide-in-from-bottom-5">
                    <div className="flex justify-between items-center mb-3">
                        <h3 className="text-white text-sm font-bold flex items-center gap-2">
                            <CloudCog size={16} className="text-blue-400" /> CEO Field Observation
                        </h3>
                        <button onClick={() => setIsOpen(false)} className="text-neutral-500 hover:text-white"><X size={16} /></button>
                    </div>
                    <form onSubmit={saveReport}>
                        <div className="relative">
                            <textarea
                                value={note}
                                onChange={e => setNote(e.target.value)}
                                placeholder="Describe bug or UI issue here..."
                                rows={3}
                                className="w-full bg-black/50 border border-white/10 rounded-xl p-3 pr-10 text-sm text-white focus:outline-none focus:border-blue-500/50 resize-none"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    if (isRecording) {
                                        // STOP RECORDING logic handled by recognition.stop() or manual toggle
                                        setIsRecording(false);
                                    } else {
                                        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
                                        if (!SpeechRecognition) {
                                            console.warn("Speech Recognition not supported in this browser.");
                                            return;
                                        }

                                        const recognition = new SpeechRecognition();
                                        recognition.lang = 'en-IN'; // Default to Indian English; could be toggled to 'te-IN'
                                        recognition.interimResults = false;
                                        recognition.maxAlternatives = 1;

                                        recognition.onstart = () => {
                                            setIsRecording(true);
                                        };

                                        recognition.onresult = (event: any) => {
                                            const transcript = event.results[0][0].transcript;
                                            setNote(prev => prev ? `${prev} ${transcript}` : transcript);
                                            setIsRecording(false);
                                        };

                                        recognition.onerror = (event: any) => {
                                            console.error("Speech Recognition Error:", event.error);
                                            setIsRecording(false);
                                        };

                                        recognition.onend = () => {
                                            setIsRecording(false);
                                        };

                                        recognition.start();
                                    }
                                }}
                                className={`absolute right-2 bottom-2 p-1.5 rounded-lg transition-colors ${isRecording ? 'bg-red-500/20 text-red-500 animate-pulse' : 'bg-white/5 text-neutral-400 hover:text-white'}`}
                                title="Record Voice Note (Speech-to-Text Support)"
                            >
                                {isTranslating ? <Loader2 size={16} className="animate-spin" /> : <Mic size={16} />}
                            </button>
                        </div>

                        {/* Severity Selector - Professional Triage */}
                        <div className="mt-3 flex gap-2">
                            {[
                                { id: 'low', label: 'Low', color: 'bg-emerald-500/10 text-emerald-500' },
                                { id: 'medium', label: 'Med', color: 'bg-blue-500/10 text-blue-500' },
                                { id: 'high', label: 'High', color: 'bg-amber-500/10 text-amber-500' },
                                { id: 'critical', label: 'P0', color: 'bg-red-500/10 text-red-500' }
                            ].map((s) => (
                                <button
                                    key={s.id}
                                    type="button"
                                    onClick={() => setSeverity(s.id as any)}
                                    className={`flex-1 py-1 rounded-md text-[10px] font-black uppercase tracking-tight transition-all border ${severity === s.id ? `${s.color} border-current` : 'bg-white/5 text-neutral-500 border-transparent hover:bg-white/10'}`}
                                >
                                    {s.label}
                                </button>
                            ))}
                        </div>

                        <div className="mt-4 flex items-center justify-between">
                            <div className="flex items-center gap-2 text-xs font-mono text-neutral-500">
                                {isOnline ? <span className="text-emerald-500">⬤ Online</span> : <span className="text-amber-500 flex items-center gap-1"><WifiOff size={10} /> Offline</span>}
                            </div>
                            <button
                                type="submit"
                                disabled={isSaving || !note.trim()}
                                className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                            >
                                {isSaving ? "Saving..." : "Save Log <"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <button
                onClick={() => setIsOpen(!isOpen)}
                aria-label="Field Reporter — report an issue"
                className="w-14 h-14 bg-blue-600 hover:bg-blue-500 rounded-full flex items-center justify-center text-white shadow-[0_0_20px_rgba(37,99,235,0.4)] transition-transform hover:scale-105 relative"
            >
                <MessageSquarePlus size={24} />
                {pendingCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-5 h-5 bg-amber-500 rounded-full flex items-center justify-center text-[10px] font-black border-2 border-neutral-950">
                        {pendingCount}
                    </span>
                )}
            </button>
        </div>
    );
}
