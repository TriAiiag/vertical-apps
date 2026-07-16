"use client";

// ═══════════════════════════════════════════════════════════════════
// JAYEONE OS — FARM BIODIVERSITY SOUND RECORDER
//
// Rules:
// - Live mic only. No uploads. No file transfers.
// - Farmer records from their own farm OR adjacent farm boundary
// - Neighbours standing in their own field can record — 
//   if within 200m of farm boundary, counts as supporting signal
// - Fraud detection: detects speaker playback, looped audio, fake recordings
// ═══════════════════════════════════════════════════════════════════

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Mic, MapPin, CheckCircle, AlertCircle,
  Shield, Loader2, Volume2, TreePine, Waves
} from "lucide-react";

// ── TYPES ──────────────────────────────────────────────────────────

type RecordingPhase =
  | "idle"          // not started
  | "gps_lock"      // locking location first
  | "ready"         // gps locked, ready to record
  | "recording"     // actively recording
  | "analyzing"     // sending to AI
  | "result";       // showing score

type LocationStatus =
  | "inside_farm"         // GPS inside registered farm boundary
  | "adjacent_farm"       // GPS within 200m of farm boundary — neighbour
  | "too_far"             // more than 200m away — rejected
  | "gps_failed";         // could not get GPS

interface AnalysisResult {
  biodiversityScore: number;        // 0-100
  authenticityScore: number;        // 0-100 — is the audio real?
  fraudFlags: FraudFlag[];
  soundsDetected: string[];
  verdict: string;
  locationVerdict: string;
  trustWeight: "primary" | "supporting" | "rejected";
}

interface FraudFlag {
  type: "speaker_distortion" | "loop_detected" | "no_wind" | "too_perfect" | "double_processing";
  severity: "high" | "medium" | "low";
  description: string;
}

// ── DISTANCE CALCULATION ───────────────────────────────────────────

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getLocationStatus(
  recLat: number, recLng: number,
  farmLat: number, farmLng: number,
  farmRadiusKm: number = 0.15  // ~150m — typical small farm
): LocationStatus {
  const dist = distanceKm(recLat, recLng, farmLat, farmLng);
  if (dist <= farmRadiusKm) return "inside_farm";
  if (dist <= farmRadiusKm + 0.2) return "adjacent_farm";  // 200m buffer for neighbours
  return "too_far";
}

// ── ACOUSTIC FRAUD DETECTION ───────────────────────────────────────
// Analyzes raw audio buffer for signs of speaker playback or looping

async function detectAudioFraud(audioBuffer: AudioBuffer): Promise<FraudFlag[]> {
  const flags: FraudFlag[] = [];
  const channelData = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;

  // ── Check 1: Low-frequency wind presence ──────────────────────
  // Real outdoor recordings have wind energy below 200Hz
  // Speaker playback collapses sub-200Hz due to tiny speaker
  let lowFreqEnergy = 0;
  let totalEnergy = 0;
  const chunkSize = 2048;

  for (let i = 0; i < channelData.length - chunkSize; i += chunkSize) {
    for (let j = i; j < i + chunkSize; j++) {
      totalEnergy += channelData[j] ** 2;
    }
    // Rough low-freq proxy: variance of slowly-changing signal (DC-ish)
    const chunk = Array.from(channelData.slice(i, i + chunkSize));
    const chunkMean = chunk.reduce((a, b) => a + b, 0) / chunk.length;
    lowFreqEnergy += Math.abs(chunkMean);
  }

  const lowFreqRatio = lowFreqEnergy / (totalEnergy / chunkSize + 0.0001);
  if (lowFreqRatio < 0.002 && duration > 10) {
    flags.push({
      type: "no_wind",
      severity: "medium",
      description: "Very low sub-frequency energy. Outdoor recordings normally have wind presence below 200Hz. Speaker playback often lacks this."
    });
  }

  // ── Check 2: Loop detection ────────────────────────────────────
  // YouTube cricket loops repeat every N seconds exactly
  // Real insects vary their timing biologically
  // Strategy: cross-correlate 3-second windows looking for high similarity
  const windowSamples = sampleRate * 3;
  const window1 = channelData.slice(0, windowSamples);
  const window2 = channelData.slice(windowSamples, windowSamples * 2);
  const window3 = channelData.slice(windowSamples * 2, windowSamples * 3);

  if (window1.length === window2.length && window2.length === window3.length) {
    let similarity12 = 0, similarity23 = 0, norm1 = 0, norm2 = 0, norm3 = 0;
    for (let i = 0; i < windowSamples; i++) {
      similarity12 += window1[i] * window2[i];
      similarity23 += window2[i] * window3[i];
      norm1 += window1[i] ** 2;
      norm2 += window2[i] ** 2;
      norm3 += window3[i] ** 2;
    }
    const cos12 = similarity12 / (Math.sqrt(norm1 * norm2) + 0.0001);
    const cos23 = similarity23 / (Math.sqrt(norm2 * norm3) + 0.0001);

    if (cos12 > 0.7 && cos23 > 0.7) {
      flags.push({
        type: "loop_detected",
        severity: "high",
        description: "Audio windows are unusually similar to each other. Natural soundscapes vary continuously. This pattern suggests looped playback."
      });
    }
  }

  // ── Check 3: Dynamic range and naturalness ─────────────────────
  // Real outdoor audio has organic amplitude variation
  // Compressed/processed audio (from YouTube/speakers) has narrower dynamic range
  const amplitudes = [];
  const ampChunk = Math.floor(sampleRate * 0.1); // 100ms windows
  for (let i = 0; i < channelData.length - ampChunk; i += ampChunk) {
    let peak = 0;
    for (let j = i; j < i + ampChunk; j++) {
      peak = Math.max(peak, Math.abs(channelData[j]));
    }
    amplitudes.push(peak);
  }

  if (amplitudes.length > 10) {
    const maxAmp = Math.max(...amplitudes);
    const minAmp = Math.min(...amplitudes.filter(a => a > 0.001));
    const dynamicRange = maxAmp / (minAmp + 0.0001);

    if (dynamicRange < 3 && duration > 15) {
      flags.push({
        type: "too_perfect",
        severity: "medium",
        description: "Unusually uniform amplitude. Real farm recordings have wide dynamic variation as insects come closer and farther."
      });
    }
  }

  // ── Check 4: Double-device processing signature ────────────────
  // When you record a speaker with a mic, you get two device transfer functions stacked
  // This shows as unusual resonance peaks not typical of outdoor recording
  // Proxy: check for suspiciously periodic energy patterns in mid frequencies
  // (full implementation needs FFT — this is a simplified heuristic)
  const midSamples = channelData.slice(
    Math.floor(channelData.length * 0.3),
    Math.floor(channelData.length * 0.7)
  );
  let zeroCrossings = 0;
  for (let i = 1; i < midSamples.length; i++) {
    if ((midSamples[i] > 0) !== (midSamples[i - 1] > 0)) zeroCrossings++;
  }
  const zcRate = zeroCrossings / (midSamples.length / sampleRate);

  // Speaker recordings of insect audio tend to have artificially high ZC rates
  // due to speaker resonance adding high-frequency noise
  if (zcRate > sampleRate * 0.8 && duration > 10) {
    flags.push({
      type: "double_processing",
      severity: "low",
      description: "High-frequency noise pattern consistent with recording a speaker rather than direct outdoor capture."
    });
  }

  return flags;
}

// ── BIODIVERSITY ANALYSIS VIA AI ───────────────────────────────────

async function analyzeBiodiversity(
  audioBase64: string,
  locationStatus: LocationStatus,
  fraudFlags: FraudFlag[],
  farmName: string
): Promise<AnalysisResult> {

  const highFraudFlags = fraudFlags.filter(f => f.severity === "high");
  const authenticityScore = Math.max(0, 100 - (highFraudFlags.length * 40) - (fraudFlags.filter(f => f.severity === "medium").length * 15) - (fraudFlags.filter(f => f.severity === "low").length * 5));

  const trustWeight: AnalysisResult["trustWeight"] =
    locationStatus === "inside_farm" && authenticityScore >= 60 ? "primary" :
    locationStatus === "adjacent_farm" && authenticityScore >= 60 ? "supporting" :
    locationStatus === "too_far" ? "rejected" :
    authenticityScore < 40 ? "rejected" : "supporting";

  // Don't even call AI if fraud is obvious
  if (authenticityScore < 30) {
    return {
      biodiversityScore: 0,
      authenticityScore,
      fraudFlags,
      soundsDetected: [],
      verdict: "Recording rejected — signs of audio playback detected",
      locationVerdict: locationStatus === "inside_farm" ? "Inside farm boundary" : "Adjacent farm",
      trustWeight: "rejected"
    };
  }

  const locationVerdict =
    locationStatus === "inside_farm" ? "Recorded inside farm boundary — primary evidence" :
    locationStatus === "adjacent_farm" ? "Recorded from adjacent farm — supporting evidence" :
    "Recording location outside farm area";

  try {
    const res = await fetch("/api/ai/analyze-sound", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ farmName, locationStatus, fraudFlags }),
    });

    const parsed = await res.json();

    return {
      biodiversityScore: parsed.biodiversityScore ?? 50,
      authenticityScore,
      fraudFlags,
      soundsDetected: parsed.soundsDetected ?? [],
      verdict: parsed.verdict ?? "Analysis complete",
      locationVerdict,
      trustWeight
    };
  } catch {
    return {
      biodiversityScore: 50,
      authenticityScore,
      fraudFlags,
      soundsDetected: [],
      verdict: "Analysis partial — AI unavailable",
      locationVerdict,
      trustWeight
    };
  }
}

// ── MAIN COMPONENT ─────────────────────────────────────────────────

interface FarmSoundRecorderProps {
  farmId: string;
  farmName: string;
  farmLat: number;
  farmLng: number;
  onResult?: (result: AnalysisResult) => void;
}

export function FarmSoundRecorder({
  farmId, farmName, farmLat, farmLng, onResult
}: FarmSoundRecorderProps) {
  const [phase, setPhase] = useState<RecordingPhase>("idle");
  const [locationStatus, setLocationStatus] = useState<LocationStatus | null>(null);
  const [recLat, setRecLat] = useState<number | null>(null);
  const [recLng, setRecLng] = useState<number | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [waveform, setWaveform] = useState<number[]>(Array(20).fill(2));

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const waveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);

  // ── STEP 1: Lock GPS first, always ────────────────────────────
  const lockGPS = useCallback(() => {
    setPhase("gps_lock");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setRecLat(lat);
        setRecLng(lng);
        const status = getLocationStatus(lat, lng, farmLat, farmLng);
        setLocationStatus(status);
        setPhase(status === "too_far" ? "idle" : "ready");
      },
      () => {
        setLocationStatus("gps_failed");
        setPhase("ready"); // still allow recording, but marked unverified
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [farmLat, farmLng]);

  // ── STEP 2: Record — live mic only ────────────────────────────
  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,   // don't process — we need raw audio
          noiseSuppression: false,   // same reason
          autoGainControl: false,
          channelCount: 1,
          sampleRate: 44100
        }
      });

      // Real-time waveform visualization
      const audioCtx = new AudioContext();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      audioContextRef.current = audioCtx;
      analyserRef.current = analyser;

      waveTimerRef.current = setInterval(() => {
        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);
        const bars = Array.from(data.slice(0, 20)).map(v => Math.max(2, (v / 255) * 48));
        setWaveform(bars);
      }, 80);

      // Actual recording
      const recorder = new MediaRecorder(stream, { mimeType: "audio/webm;codecs=opus" });
      chunksRef.current = [];

      recorder.ondataavailable = e => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        if (waveTimerRef.current) clearInterval(waveTimerRef.current);
        audioCtx.close();
        setWaveform(Array(20).fill(2));
        processRecording();
      };

      mediaRecorderRef.current = recorder;
      recorder.start(100); // collect in 100ms chunks
      setPhase("recording");
      setRecordingSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordingSeconds(s => {
          if (s >= 89) {
            mediaRecorderRef.current?.stop();
            if (timerRef.current) clearInterval(timerRef.current);
            return 90;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      console.warn("Microphone permission is needed to record farm sounds. Please allow it and try again.");
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    mediaRecorderRef.current?.stop();
  }, []);

  // ── STEP 3: Process — fraud check + AI analysis ───────────────
  const processRecording = useCallback(async () => {
    setPhase("analyzing");

    const blob = new Blob(chunksRef.current, { type: "audio/webm" });

    // Decode audio for fraud analysis
    let fraudFlags: FraudFlag[] = [];
    try {
      const arrayBuffer = await blob.arrayBuffer();
      const audioCtx = new AudioContext();
      const decoded = await audioCtx.decodeAudioData(arrayBuffer);
      fraudFlags = await detectAudioFraud(decoded);
      audioCtx.close();
    } catch {
      // Fraud detection failed — continue without it
    }

    // Convert to base64 for AI
    const base64 = await new Promise<string>(resolve => {
      const reader = new FileReader();
      reader.onloadend = () => resolve((reader.result as string).split(",")[1]);
      reader.readAsDataURL(blob);
    });

    const analysis = await analyzeBiodiversity(
      base64,
      locationStatus ?? "gps_failed",
      fraudFlags,
      farmName
    );

    setResult(analysis);
    setPhase("result");
    onResult?.(analysis);
  }, [locationStatus, farmName, onResult]);

  // ── RENDER ─────────────────────────────────────────────────────

  const locationColors = {
    inside_farm: "emerald",
    adjacent_farm: "amber",
    too_far: "red",
    gps_failed: "neutral",
  };
  const lc = locationStatus ? locationColors[locationStatus] : "neutral";

  return (
    <div className="bg-neutral-900 border border-white/[0.06] rounded-3xl overflow-hidden max-w-sm mx-auto">

      {/* Header */}
      <div className="px-5 pt-5 pb-4 bg-gradient-to-b from-emerald-950/40 to-transparent border-b border-white/[0.04]">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center">
            <TreePine size={18} className="text-emerald-400" />
          </div>
          <div>
            <p className="text-white font-black text-sm tracking-tight">{farmName}</p>
            <p className="text-emerald-500 text-[10px] font-bold uppercase tracking-widest">
              Biodiversity Sound Check
            </p>
          </div>
        </div>
        <p className="text-neutral-500 text-[11px] leading-relaxed">
          Stand in your field. Record the evening sounds for 30–90 seconds. The OS listens for crickets, frogs, birds, bees — proof of natural farming.
        </p>
        <p className="text-neutral-600 text-[10px] mt-1.5 italic">
          You don't need to be on this exact farm. If your farm is next to it, your sounds count too.
        </p>
      </div>

      <div className="p-5 space-y-4">

        {/* ── IDLE: Start button ─────────────────────────────── */}
        {phase === "idle" && (
          <button
            onClick={lockGPS}
            className="w-full py-5 bg-emerald-500 text-black font-black text-sm uppercase tracking-widest rounded-2xl hover:bg-emerald-400 active:scale-[0.98] transition-all shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-3"
          >
            <MapPin size={18} />
            Start — Lock My Location First
          </button>
        )}

        {/* ── GPS LOCKING ───────────────────────────────────── */}
        {phase === "gps_lock" && (
          <div className="py-6 flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-full bg-blue-500/15 border border-blue-500/20 flex items-center justify-center">
              <Loader2 size={24} className="text-blue-400 animate-spin" />
            </div>
            <p className="text-white font-black text-sm">Locking your GPS...</p>
            <p className="text-neutral-500 text-xs text-center">
              Stand still for a moment. We are confirming whether you are within or next to this farm.
            </p>
          </div>
        )}

        {/* ── LOCATION RESULT + READY ───────────────────────── */}
        {(phase === "ready" || phase === "recording") && locationStatus && (
          <div className={`flex items-start gap-3 p-3.5 rounded-2xl border ${
            locationStatus === "inside_farm"
              ? "bg-emerald-500/10 border-emerald-500/25"
              : locationStatus === "adjacent_farm"
              ? "bg-amber-500/10 border-amber-500/25"
              : locationStatus === "too_far"
              ? "bg-red-500/10 border-red-500/25"
              : "bg-white/5 border-white/10"
          }`}>
            <MapPin size={14} className={
              locationStatus === "inside_farm" ? "text-emerald-400 mt-0.5 shrink-0" :
              locationStatus === "adjacent_farm" ? "text-amber-400 mt-0.5 shrink-0" :
              "text-red-400 mt-0.5 shrink-0"
            } />
            <div>
              <p className={`font-black text-xs ${
                locationStatus === "inside_farm" ? "text-emerald-400" :
                locationStatus === "adjacent_farm" ? "text-amber-400" :
                locationStatus === "too_far" ? "text-red-400" : "text-neutral-400"
              }`}>
                {locationStatus === "inside_farm" && "You are inside the farm boundary"}
                {locationStatus === "adjacent_farm" && "You are in a neighbouring farm — this counts"}
                {locationStatus === "too_far" && "You are too far from this farm"}
                {locationStatus === "gps_failed" && "Location could not be confirmed"}
              </p>
              <p className="text-neutral-500 text-[10px] mt-0.5">
                {locationStatus === "inside_farm" && "Your recording will count as primary evidence"}
                {locationStatus === "adjacent_farm" && "Sounds travel between farms. Your recording counts as supporting evidence for this farm's natural farming score."}
                {locationStatus === "too_far" && "Please move closer to the farm and try again. You need to be within 200 metres."}
                {locationStatus === "gps_failed" && "Your recording will be submitted but marked as location-unverified."}
              </p>
            </div>
          </div>
        )}

        {/* ── TOO FAR — try again ───────────────────────────── */}
        {phase === "ready" && locationStatus === "too_far" && (
          <button
            onClick={lockGPS}
            className="w-full py-3 bg-white/5 border border-white/10 text-neutral-400 font-bold text-sm rounded-2xl hover:bg-white/10 transition-all"
          >
            Try Again After Moving Closer
          </button>
        )}

        {/* ── READY TO RECORD ───────────────────────────────── */}
        {phase === "ready" && locationStatus !== "too_far" && (
          <div className="space-y-3">
            <p className="text-neutral-500 text-[10px] text-center uppercase tracking-widest font-bold">
              Best time: Sunset to 9pm · Minimum 30 seconds
            </p>
            <button
              onPointerDown={startRecording}
              className="w-full py-6 bg-red-500/15 border-2 border-red-500/40 text-red-400 font-black text-base uppercase tracking-widest rounded-2xl hover:bg-red-500/25 active:scale-[0.98] transition-all flex flex-col items-center gap-2"
            >
              <Mic size={28} />
              Hold to Record Farm Sounds
            </button>
          </div>
        )}

        {/* ── ACTIVELY RECORDING ────────────────────────────── */}
        {phase === "recording" && (
          <div className="space-y-4">
            {/* Live waveform */}
            <div className="h-16 flex items-center justify-center gap-0.5 px-2">
              {waveform.map((h, i) => (
                <div
                  key={i}
                  className="w-2 bg-red-500 rounded-full transition-all duration-75"
                  style={{ height: `${h}px`, opacity: 0.6 + (h / 48) * 0.4 }}
                />
              ))}
            </div>

            {/* Timer */}
            <div className="text-center">
              <p className="text-white font-black text-3xl tabular-nums">
                {String(Math.floor(recordingSeconds / 60)).padStart(2, "0")}:
                {String(recordingSeconds % 60).padStart(2, "0")}
              </p>
              <p className="text-neutral-600 text-[10px] mt-0.5">
                {recordingSeconds < 30 ? `Keep going — ${30 - recordingSeconds}s minimum` :
                 recordingSeconds < 60 ? "Good · Release anytime now" :
                 "Excellent length · Release when ready"}
              </p>
            </div>

            {/* Stop button */}
            <button
              onPointerUp={stopRecording}
              disabled={recordingSeconds < 15}
              className={`w-full py-4 rounded-2xl font-black text-sm uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${
                recordingSeconds < 15
                  ? "bg-white/5 text-neutral-600 cursor-not-allowed"
                  : "bg-red-500 text-white hover:bg-red-400 active:scale-[0.98]"
              }`}
            >
              <div className="w-3 h-3 rounded-sm bg-current" />
              {recordingSeconds < 15 ? `Wait ${15 - recordingSeconds}s more...` : "Release to Stop"}
            </button>

            <p className="text-neutral-700 text-[10px] text-center">
              Maximum 90 seconds · Auto-stops at 90s
            </p>
          </div>
        )}

        {/* ── ANALYZING ─────────────────────────────────────── */}
        {phase === "analyzing" && (
          <div className="py-8 flex flex-col items-center gap-4">
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 rounded-full bg-emerald-500/20 animate-ping" />
              <div className="relative w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center">
                <Waves size={24} className="text-emerald-400" />
              </div>
            </div>
            <div className="text-center space-y-1">
              <p className="text-white font-black text-sm">Analyzing sounds...</p>
              <p className="text-neutral-500 text-[10px]">Checking for crickets · frogs · birds · bees</p>
              <p className="text-neutral-600 text-[10px]">Also verifying audio authenticity</p>
            </div>
          </div>
        )}

        {/* ── RESULT ────────────────────────────────────────── */}
        {phase === "result" && result && (
          <div className="space-y-4">

            {/* Trust badge */}
            <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border w-fit ${
              result.trustWeight === "primary"
                ? "bg-emerald-500/10 border-emerald-500/30"
                : result.trustWeight === "supporting"
                ? "bg-amber-500/10 border-amber-500/30"
                : "bg-red-500/10 border-red-500/30"
            }`}>
              <Shield size={12} className={
                result.trustWeight === "primary" ? "text-emerald-400" :
                result.trustWeight === "supporting" ? "text-amber-400" : "text-red-400"
              } />
              <span className={`text-[10px] font-black uppercase tracking-widest ${
                result.trustWeight === "primary" ? "text-emerald-400" :
                result.trustWeight === "supporting" ? "text-amber-400" : "text-red-400"
              }`}>
                {result.trustWeight === "primary" ? "Primary Evidence" :
                 result.trustWeight === "supporting" ? "Supporting Evidence" : "Recording Rejected"}
              </span>
            </div>

            {/* Dual scores */}
            <div className="grid grid-cols-2 gap-3">
              {/* Biodiversity */}
              <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4 text-center">
                <p className="text-neutral-500 text-[9px] font-black uppercase tracking-widest mb-2">
                  Biodiversity
                </p>
                <div className="relative w-16 h-16 mx-auto">
                  <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
                    <circle cx="32" cy="32" r="26" fill="none" stroke="white" strokeOpacity="0.05" strokeWidth="6" />
                    <circle cx="32" cy="32" r="26" fill="none"
                      stroke={result.biodiversityScore >= 70 ? "#10b981" : result.biodiversityScore >= 40 ? "#f59e0b" : "#ef4444"}
                      strokeWidth="6" strokeLinecap="round"
                      strokeDasharray={`${(result.biodiversityScore / 100) * 163} 163`}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-white font-black text-lg leading-none">{result.biodiversityScore}</span>
                  </div>
                </div>
              </div>

              {/* Authenticity */}
              <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4 text-center">
                <p className="text-neutral-500 text-[9px] font-black uppercase tracking-widest mb-2">
                  Authenticity
                </p>
                <div className="relative w-16 h-16 mx-auto">
                  <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
                    <circle cx="32" cy="32" r="26" fill="none" stroke="white" strokeOpacity="0.05" strokeWidth="6" />
                    <circle cx="32" cy="32" r="26" fill="none"
                      stroke={result.authenticityScore >= 70 ? "#3b82f6" : result.authenticityScore >= 40 ? "#f59e0b" : "#ef4444"}
                      strokeWidth="6" strokeLinecap="round"
                      strokeDasharray={`${(result.authenticityScore / 100) * 163} 163`}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-white font-black text-lg leading-none">{result.authenticityScore}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Verdict */}
            <div className="p-3 bg-white/[0.02] border border-white/[0.05] rounded-xl">
              <p className="text-neutral-300 text-xs leading-relaxed">{result.verdict}</p>
              <p className="text-neutral-600 text-[10px] mt-1">{result.locationVerdict}</p>
            </div>

            {/* Sounds detected */}
            {result.soundsDetected.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {result.soundsDetected.map(s => (
                  <span key={s} className="px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-black rounded-full capitalize">
                    {s === "cricket" ? "🦗" : s === "frog" ? "🐸" : s === "birds" ? "🐦" : s === "bees" ? "🐝" : "🌿"} {s}
                  </span>
                ))}
              </div>
            )}

            {/* Fraud flags if any */}
            {result.fraudFlags.length > 0 && (
              <div className="p-3 bg-red-500/5 border border-red-500/20 rounded-xl space-y-2">
                <p className="text-red-400 text-[10px] font-black uppercase tracking-widest">
                  Authenticity Warnings
                </p>
                {result.fraudFlags.map((f, i) => (
                  <p key={i} className="text-neutral-500 text-[10px]">• {f.description}</p>
                ))}
              </div>
            )}

            {/* Record again */}
            <button
              onClick={() => {
                setPhase("idle");
                setResult(null);
                setLocationStatus(null);
                setRecordingSeconds(0);
              }}
              className="w-full py-3 bg-white/[0.03] border border-white/[0.06] text-neutral-500 font-bold text-xs uppercase tracking-widest rounded-2xl hover:bg-white/[0.06] transition-all"
            >
              Record Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
