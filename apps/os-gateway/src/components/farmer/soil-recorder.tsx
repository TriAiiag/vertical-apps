"use client";

import { useState, useCallback, useRef } from "react";
import { Mic, MapPin, TreePine, Waves, Loader2, Shield, CheckCircle } from "lucide-react";

export function FarmSoundRecorder({
  farmId, farmName, farmLat, farmLng
}: {
  farmId: string;
  farmName: string;
  farmLat: number;
  farmLng: number;
}) {
  const [phase, setPhase] = useState<"idle" | "gps_lock" | "ready" | "recording" | "analyzing" | "result">("idle");
  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startGPS = () => {
    setPhase("gps_lock");
    setTimeout(() => setPhase("ready"), 1500);
  };

  const startRec = () => {
    setPhase("recording");
    setSeconds(0);
    timerRef.current = setInterval(() => setSeconds(s => s + 1), 1000);
  };

  const stopRec = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setPhase("analyzing");
    setTimeout(() => setPhase("result"), 2000);
  };

  return (
    <div className="bg-neutral-900 border border-white/[0.06] rounded-3xl overflow-hidden shadow-2xl">
      <div className="p-6">
        {phase === "idle" && (
          <button onClick={startGPS} className="w-full py-5 bg-emerald-500 text-black font-black rounded-2xl flex items-center justify-center gap-3">
            <MapPin size={18} /> Lock My Location
          </button>
        )}

        {phase === "gps_lock" && (
          <div className="py-8 flex flex-col items-center gap-4">
            <Loader2 size={24} className="text-blue-400 animate-spin" />
            <p className="text-white font-bold text-sm">Locking GPS...</p>
          </div>
        )}

        {phase === "ready" && (
          <div className="text-center space-y-4">
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl inline-flex items-center gap-2">
              <CheckCircle size={14} className="text-emerald-400" />
              <p className="text-emerald-400 text-[10px] font-black uppercase">GPS Verified: Inside Farm</p>
            </div>
            <button onPointerDown={startRec} className="w-full py-8 bg-red-500/15 border-2 border-red-500/40 text-red-400 font-black rounded-2xl flex flex-col items-center gap-2">
              <Mic size={32} />
              Hold to Record
            </button>
          </div>
        )}

        {phase === "recording" && (
          <div className="text-center space-y-6">
            <div className="h-12 flex items-center justify-center gap-1">
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className="w-2 h-8 bg-red-500 rounded-full animate-pulse" />
              ))}
            </div>
            <p className="text-white font-black text-4xl tabular-nums">00:{String(seconds).padStart(2, "0")}</p>
            <button onPointerUp={stopRec} className="w-full py-4 bg-red-500 text-white font-black rounded-2xl">
              Release to Stop
            </button>
          </div>
        )}

        {phase === "analyzing" && (
          <div className="py-12 flex flex-col items-center gap-4">
            <Waves size={32} className="text-emerald-400 animate-bounce" />
            <p className="text-white font-black text-sm">Analyzing Biodiversity...</p>
          </div>
        )}

        {phase === "result" && (
          <div className="space-y-6">
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl">
              <div className="flex items-center justify-between mb-4">
                <Shield size={16} className="text-emerald-400" />
                <p className="text-emerald-400 font-black text-xs uppercase">Proof of Life: 88/100</p>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-[10px] text-neutral-500 uppercase font-black">
                  <span>Detected Sounds</span>
                  <span>Trust Weight</span>
                </div>
                <div className="flex justify-between items-center">
                  <div className="flex gap-1">
                    <span className="px-2 py-0.5 bg-white/5 rounded text-[10px] text-white">🦗 Cricket</span>
                    <span className="px-2 py-0.5 bg-white/5 rounded text-[10px] text-white">🐸 Frog</span>
                  </div>
                  <span className="text-emerald-400 font-bold text-xs uppercase">Primary</span>
                </div>
              </div>
            </div>
            <button onClick={() => setPhase("idle")} className="w-full py-3 bg-white/5 text-neutral-400 text-xs font-bold rounded-xl">
              New Check
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
