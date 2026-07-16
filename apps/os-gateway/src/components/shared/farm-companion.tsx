"use client";

import { VideoCamera } from "@/components/admin/video-camera";
import { X, Camera, Video, ArrowLeft } from "lucide-react";

import { useFarmCompanion } from "./_hooks/useFarmCompanion";
import { CompanionOrb } from "./_components/CompanionOrb";
import { ActionCard } from "./_components/ActionCard";
import { DiagnosticSkeleton } from "./_components/DiagnosticSkeleton";
import { QUICK_ACTIONS } from "./_utils/farm-companion.utils";

// ─── MAIN FARM COMPANION ──────────────────────────────────────────────
export default function FarmCompanion() {
  const {
    farmer, state, messages, isRecording, currentSpoken,
    language, setLanguage, showCamera, setShowCamera,
    cameraMode, setCameraMode, isAnalyzing, diagnosticStep,
    messagesEndRef, handleQuickAction, handleCameraComplete,
    startListening, stopListening,
  } = useFarmCompanion();

  return (
    <div className="min-h-screen bg-neutral-950 flex flex-col font-sans"
      style={{ fontFamily: "'Noto Sans Telugu', 'Noto Sans', sans-serif" }}>

      {/* Ambient background */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(16,185,129,0.08),transparent_60%)]" />
        <div className="absolute bottom-0 left-0 right-0 h-64 bg-gradient-to-t from-emerald-950/20 to-transparent" />
      </div>

      {/* ── HEADER ── */}
      <div className="relative z-10 flex items-center justify-between px-5 pt-10 pb-4">
        <div>
          <p className="text-emerald-500 text-[10px] font-black uppercase tracking-[0.3em]">Jayeone OS</p>
          <h1 className="text-white font-black text-xl tracking-tight">Farm Companion</h1>
        </div>
        {/* Language selector */}
        <div className="flex gap-1.5">
          {(["Telugu", "Hindi", "Kannada", "English"] as const).map(lang => (
            <button
              key={lang}
              onClick={() => setLanguage(lang)}
              className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase transition-all ${
                language === lang
                  ? "bg-emerald-500 text-black"
                  : "bg-white/5 text-neutral-500 border border-white/10"
              }`}
            >
              {lang === "Telugu" ? "తె" : lang === "Hindi" ? "हि" : lang === "Kannada" ? "ಕ" : "EN"}
            </button>
          ))}
        </div>
      </div>

      {/* ── ORB + STATUS ── */}
      <div className="relative z-10 flex flex-col items-center py-6 gap-4">
        <CompanionOrb state={state} />

        {/* State label */}
        <div className="flex items-center gap-2 px-4 py-1.5 bg-white/5 border border-white/10 rounded-full">
          <div className={`w-1.5 h-1.5 rounded-full ${
            state === "listening" ? "bg-red-500 animate-pulse" :
            state === "thinking"  ? "bg-amber-500 animate-pulse" :
            state === "speaking"  ? "bg-emerald-500 animate-pulse" :
            "bg-neutral-600"
          }`} />
          <span className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">
            {state === "sleeping"  ? "Sleeping" :
             state === "listening" ? "మీరు మాట్లాడండి..." :
             state === "thinking"  ? "ఆలోచిస్తున్నాను..." :
             state === "speaking"  ? "చెప్తున్నాను..." :
             "మాట్లాడండి"}
          </span>
        </div>

        {/* Current spoken text */}
        {currentSpoken && state === "speaking" && (
          <div className="mx-5 px-4 py-3 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl max-w-xs text-center">
            <p className="text-emerald-300 text-sm leading-relaxed">{currentSpoken}</p>
          </div>
        )}

        {/* 📊 ARBITER DIAGNOSTIC SKELETON (Sprint 1) */}
        {isAnalyzing && (
          <DiagnosticSkeleton diagnosticStep={diagnosticStep} farmerLanguage={farmer?.language} />
        )}
      </div>

      {/* ── CONVERSATION HISTORY ── */}
      {messages.length > 0 && (
        <div className="relative z-10 flex-1 overflow-y-auto px-4 space-y-3 max-h-[280px] mb-2">
          {messages.slice(-6).map((msg, i) => (
            <div key={i} className={`flex ${msg.role === "farmer" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                msg.role === "farmer"
                  ? "bg-blue-500/20 border border-blue-500/20 rounded-br-sm"
                  : "bg-white/5 border border-white/10 rounded-bl-sm"
              }`}>
                <p className={`text-sm leading-relaxed ${msg.role === "farmer" ? "text-blue-200" : "text-neutral-200"}`}>
                  {msg.text}
                </p>
                {msg.action && msg.action.type !== "none" && (
                  <div className="mt-2">
                    <ActionCard
                      action={msg.action}
                      farmer={farmer}
                      onOpenCamera={() => setShowCamera(true)}
                    />
                  </div>
                )}
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>
      )}

      {/* ── QUICK ACTIONS ── */}
      <div className="relative z-10 px-4 pb-3">
        <p className="text-neutral-600 text-[9px] font-black uppercase tracking-widest mb-2 px-1">Quick Actions</p>
        <div className="grid grid-cols-3 gap-2">
          {QUICK_ACTIONS.map(action => (
            <button
              key={action.label}
              onClick={() => handleQuickAction(action.intent)}
              disabled={state === "listening" || state === "thinking"}
              className="flex flex-col items-center gap-1.5 p-3 bg-white/[0.03] border border-white/[0.06] rounded-2xl hover:bg-white/[0.07] hover:border-white/[0.12] transition-all active:scale-95 disabled:opacity-40"
            >
              <span className="text-2xl">{action.icon}</span>
              <span className="text-white text-[10px] font-black">{action.label}</span>
              <span className="text-neutral-600 text-[8px]">{action.labelTelugu}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── MAIN VOICE BUTTON ── */}
      <div className="relative z-10 px-8 pb-10 pt-2">
        <button
          onPointerDown={() => startListening()}
          onPointerUp={stopListening}
          onPointerLeave={stopListening}
          disabled={state === "thinking" || state === "speaking"}
          className={`w-full py-5 rounded-3xl font-black text-base uppercase tracking-widest transition-all shadow-2xl flex items-center justify-center gap-3 select-none ${
            isRecording
              ? "bg-red-500 text-white shadow-red-500/30 scale-[0.97]"
              : state === "thinking"
              ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
              : state === "speaking"
              ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
              : "bg-emerald-500 text-black shadow-emerald-500/30 hover:bg-emerald-400 active:scale-[0.97]"
          }`}
        >
          <span className="text-2xl">
            {isRecording ? "🎙️" : state === "thinking" ? "🌿" : state === "speaking" ? "🔊" : "🎤"}
          </span>
          {isRecording
            ? "మాట్లాడండి... (మాట్లాడటం ఆపండి)"
            : state === "thinking" ? "ఆలోచిస్తున్నాను..."
            : state === "speaking" ? "వింటున్నాను..."
            : "నొక్కి పట్టుకుని మాట్లాడండి"}
        </button>
        <p className="text-center text-neutral-700 text-[10px] mt-2 font-bold">
          Hold to speak · Release to send · Any language works
        </p>
      </div>

      {/* ── CAMERA OVERLAY (Batch 2) ── */}
      {showCamera && (
        <div className="fixed inset-0 z-[100] bg-black flex flex-col animate-in fade-in duration-300">
          <div className="flex items-center justify-between p-6 border-b border-white/10 bg-black/80 backdrop-blur-xl">
            <button
              onClick={() => { setShowCamera(false); setCameraMode(null); }}
              className="p-2 -ml-2 text-white/60 hover:text-white transition-colors"
            >
              {cameraMode ? <ArrowLeft size={24} /> : <X size={24} />}
            </button>
            <h2 className="text-white font-black uppercase tracking-widest text-sm">
              {cameraMode === "scan" ? "Path A: 4-Photo Scan" : cameraMode === "video-quick" ? "Path B: 15s Video" : "Choose Path"}
            </h2>
            <div className="w-10" /> {/* Spacer */}
          </div>

          <div className="flex-1 flex flex-col items-center justify-center p-6 relative">
            {!cameraMode ? (
              <div className="w-full max-w-sm space-y-6 animate-in zoom-in duration-300">
                <div className="text-center space-y-2 mb-8">
                  <p className="text-emerald-500 font-black uppercase text-[10px] tracking-[0.3em]">Select Protocol</p>
                  <h3 className="text-white text-2xl font-black">How do you want to scan?</h3>
                </div>

                <button
                  onClick={() => setCameraMode("scan")}
                  className="w-full p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center gap-6 hover:bg-emerald-500/10 hover:border-emerald-500/50 transition-all group"
                >
                  <div className="w-16 h-16 bg-emerald-500/20 rounded-2xl flex items-center justify-center group-hover:bg-emerald-500 transition-colors">
                    <Camera className="text-emerald-500 group-hover:text-black" size={32} />
                  </div>
                  <div className="text-left">
                    <p className="text-white font-black text-lg">Path A: 4 Photos</p>
                    <p className="text-neutral-500 text-xs mt-1">Guided steps with Telugu voice instructions</p>
                  </div>
                </button>

                <button
                  onClick={() => setCameraMode("video-quick")}
                  className="w-full p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center gap-6 hover:bg-emerald-500/10 hover:border-emerald-500/50 transition-all group"
                >
                  <div className="w-16 h-16 bg-blue-500/20 rounded-2xl flex items-center justify-center group-hover:bg-blue-500 transition-colors">
                    <Video className="text-blue-500 group-hover:text-black" size={32} />
                  </div>
                  <div className="text-left">
                    <p className="text-white font-black text-lg">Path B: 15s Video</p>
                    <p className="text-neutral-500 text-xs mt-1">Hold the camera and rotate around the crop</p>
                  </div>
                </button>
              </div>
            ) : (
              <div className="w-full h-full max-h-[600px]">
                <VideoCamera
                  mode={cameraMode}
                  onRecordingComplete={handleCameraComplete}
                />
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
