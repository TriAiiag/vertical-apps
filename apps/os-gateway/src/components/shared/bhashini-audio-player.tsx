'use client';

import { useState, useEffect } from "react";
import { Volume2, Loader2, Play, Pause, Languages, ShieldCheck } from "lucide-react";

interface BhashiniAudioPlayerProps {
    originalText: string;
    sourceLanguage: 'Telugu' | 'Hindi' | 'Tamil' | 'English';
    targetLanguage?: 'English';
    isVoiceVerified?: boolean; // Phase 6.2: Sovereign Fingerprint passed
}

export function BhashiniAudioPlayer({ originalText, sourceLanguage, targetLanguage = 'English', isVoiceVerified = true }: BhashiniAudioPlayerProps) {
    const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'playing'>('idle');
    const [audioMode, setAudioMode] = useState<'TRANSLATED' | 'RAW'>('TRANSLATED'); // The Phase 6.2 Dual Toggle
    const [progress, setProgress] = useState(0);

    // Simulate Asynchronous Bhashini Voice Translation
    const handlePlayClick = () => {
        if (status === 'playing') {
            setStatus('ready');
            return;
        }

        if (status === 'idle') {
            setStatus('loading');

            // Simulate progressive loading of audio bytes
            let currentProgress = 0;
            const interval = setInterval(() => {
                currentProgress += 15;
                if (currentProgress >= 100) {
                    clearInterval(interval);
                    setStatus('playing');
                    setProgress(100);
                } else {
                    setProgress(currentProgress);
                }
            }, 200);
            return;
        }

        if (status === 'ready') {
            setStatus('playing');
        }
    };

    // Auto-reset when "playing" finishes (simulated after 4 seconds)
    useEffect(() => {
        let timer: NodeJS.Timeout;
        if (status === 'playing') {
            timer = setTimeout(() => {
                setStatus('ready');
                setProgress(100);
            }, 4000);
        }
        return () => clearTimeout(timer);
    }, [status]);

    return (
        <div className="w-full bg-black/40 border border-white/5 rounded-xl p-3 flex flex-col gap-2 relative overflow-hidden group hover:border-white/10 transition-colors">
            {/* Background Progress Bar (Optimistic UI) */}
            {(status === 'loading' || status === 'playing' || status === 'ready') && (
                <div
                    className="absolute top-0 left-0 h-full bg-blue-500/10 transition-all duration-300 ease-out"
                    style={{ width: `${progress}%` }}
                />
            )}

            <div className="flex items-center justify-between relative z-10">
                <div className="flex items-center gap-3">
                    <button
                        onClick={handlePlayClick}
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${status === 'loading' ? 'bg-blue-500/20 text-blue-400' :
                            status === 'playing' ? 'bg-blue-500 text-white shadow-lg shadow-blue-500/20' :
                                'bg-white/10 text-white hover:bg-white/20'
                            }`}
                    >
                        {status === 'loading' ? <Loader2 size={14} className="animate-spin" /> :
                            status === 'playing' ? <Pause size={14} /> :
                                <Play size={14} className="ml-0.5" />}
                    </button>
                    <div>
                        <div className="flex items-center gap-1.5">
                            <p className="text-xs font-bold text-white flex items-center gap-1.5">
                                Farmer's Voice Origin
                            </p>
                            {isVoiceVerified && (
                                <div className="flex items-center justify-center bg-blue-500 rounded-full p-0.5" title="Sovereign Voice Verified (Biometric Match: 99.2%)">
                                    <ShieldCheck size={10} className="text-white" />
                                </div>
                            )}
                        </div>
                        <p className="text-[10px] text-neutral-400 mt-0.5">
                            {status === 'loading'
                                ? (audioMode === 'TRANSLATED' ? 'Running Qwen3-TTS Clone...' : 'Applying RNNoise Filter...')
                                : (audioMode === 'TRANSLATED' ? `Qwen3 Clone: ${sourceLanguage} → ${targetLanguage}` : `Raw Audio (${sourceLanguage})`)}
                        </p>
                    </div>
                </div>

                {/* The Audio Toggle (Phase 6.2) */}
                <div className="flex bg-black/50 p-1 rounded-lg border border-white/5 relative z-10">
                    <button
                        onClick={(e) => { e.stopPropagation(); setAudioMode('TRANSLATED'); setStatus('idle'); }}
                        className={`text-[9px] font-black uppercase tracking-wider px-2 py-1 rounded transition-colors ${audioMode === 'TRANSLATED' ? 'bg-blue-500 text-white' : 'text-neutral-500 hover:text-white'}`}
                    >
                        Translated
                    </button>
                    <button
                        onClick={(e) => { e.stopPropagation(); setAudioMode('RAW'); setStatus('idle'); }}
                        className={`text-[9px] font-black uppercase tracking-wider px-2 py-1 rounded transition-colors ${audioMode === 'RAW' ? 'bg-amber-500 text-black' : 'text-neutral-500 hover:text-white'}`}
                    >
                        Original
                    </button>
                </div>

                {status === 'playing' && (
                    <div className="flex items-center gap-1 relative z-10 ml-2">
                        <div className={`w-1 h-3 rounded-full animate-bounce ${audioMode === 'TRANSLATED' ? 'bg-blue-400' : 'bg-amber-400'}`} style={{ animationDelay: '0ms' }} />
                        <div className={`w-1 h-4 rounded-full animate-bounce ${audioMode === 'TRANSLATED' ? 'bg-blue-400' : 'bg-amber-400'}`} style={{ animationDelay: '150ms' }} />
                        <div className={`w-1 h-2 rounded-full animate-bounce ${audioMode === 'TRANSLATED' ? 'bg-blue-400' : 'bg-amber-400'}`} style={{ animationDelay: '300ms' }} />
                        <div className={`w-1 h-3 rounded-full animate-bounce ${audioMode === 'TRANSLATED' ? 'bg-blue-400' : 'bg-amber-400'}`} style={{ animationDelay: '450ms' }} />
                    </div>
                )}
            </div>

            {status === 'playing' && (
                <div className={`mt-2 text-[10px] italic px-2 border-l-2 relative z-10 animate-fade-in ${audioMode === 'TRANSLATED' ? 'text-blue-300 border-blue-500/30' : 'text-amber-300 border-amber-500/30'}`}>
                    "{audioMode === 'TRANSLATED' ? originalText : 'నా పేరు శ్రీనివాస్, ఇది నా స్వచ్ఛమైన కోత.'}"
                </div>
            )}
        </div>
    );
}
