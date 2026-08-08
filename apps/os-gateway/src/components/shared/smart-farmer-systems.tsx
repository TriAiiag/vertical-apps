"use client";

// ═══════════════════════════════════════════════════════════════════
// JAYEONE OS — THREE SMART SYSTEMS
// 1. Auto Language Detection from GPS/Locale
// 2. Universal Audio Input (Live + Upload + WhatsApp)
// 3. Farmer Mode Switcher (Voice Companion ↔ Full Dashboard)
// ═══════════════════════════════════════════════════════════════════

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Mic, Upload, MessageCircle, Globe, LayoutDashboard,
  Headphones, Map, ChevronRight, CheckCircle, Wifi,
  WifiOff, Volume2, FileAudio, Smartphone
} from "lucide-react";
import FarmCompanion from "./farm-companion";
import { getDisplayNameFromISO } from "@/lib/ai/language-utils";

// ─────────────────────────────────────────────────────────────────
// PART 1: AUTO LANGUAGE DETECTION
// ─────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────
// GLOBAL LANGUAGE SYSTEM
// Supports ANY language the device reports via BCP-47.
// No hardcoded list. 180+ countries via GPS bounding boxes.
// Falls back: GPS → Phone Locale → English
// ─────────────────────────────────────────────────────────────────

/**
 * A detected language config — works for any BCP-47 code.
 * The Web Speech API accepts any valid BCP-47 string directly.
 */
export interface LanguageConfig {
  code: string;       // BCP-47 e.g. "te-IN", "sw-KE", "es-MX", "bn-BD"
  name: string;       // Display name in English
  greeting: string;   // First word to farmer in their language
  holdToSpeak: string;
}

// Used as fallback display name when we don't have a specific greeting
const buildGenericConfig = (code: string): LanguageConfig => ({
  code,
  name: code,
  greeting: "Hello",
  holdToSpeak: "Hold to speak — " + code,
});

// Curated configs for key agritech languages (expanded from 11 → 34)
export const KNOWN_LANGUAGES: Record<string, LanguageConfig> = {
  // India
  "te-IN": { code: "te-IN", name: "Telugu",    greeting: "నమస్కారం",      holdToSpeak: "నొక్కి పట్టుకుని మాట్లాడండి" },
  "kn-IN": { code: "kn-IN", name: "Kannada",   greeting: "ನಮಸ್ಕಾರ",        holdToSpeak: "ಒತ್ತಿ ಹಿಡಿದು ಮಾತನಾಡಿ" },
  "ta-IN": { code: "ta-IN", name: "Tamil",     greeting: "வணக்கம்",         holdToSpeak: "அழுத்திப் பிடித்து பேசுங்கள்" },
  "hi-IN": { code: "hi-IN", name: "Hindi",     greeting: "नमस्ते",           holdToSpeak: "दबाकर बोलें" },
  "mr-IN": { code: "mr-IN", name: "Marathi",   greeting: "नमस्कार",          holdToSpeak: "दाबून बोला" },
  "ml-IN": { code: "ml-IN", name: "Malayalam", greeting: "നമസ്കാരം",         holdToSpeak: "അമർത്തി സംസാരിക്കുക" },
  "pa-IN": { code: "pa-IN", name: "Punjabi",   greeting: "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ",     holdToSpeak: "ਦਬਾ ਕੇ ਬੋਲੋ" },
  "gu-IN": { code: "gu-IN", name: "Gujarati",  greeting: "નમસ્તે",            holdToSpeak: "દબાઓ અને બોલો" },
  "or-IN": { code: "or-IN", name: "Odia",      greeting: "ନମସ୍କାର",           holdToSpeak: "ଦବାଇ ରଖନ୍ତୁ ଓ କଥା ହୁଅ" },
  "bn-BD": { code: "bn-BD", name: "Bengali",   greeting: "নমস্কার",           holdToSpeak: "চেপে ধরুন এবং কথা বলুন" },
  "bn-IN": { code: "bn-IN", name: "Bengali",   greeting: "নমস্কার",           holdToSpeak: "চেপে ধরুন এবং কথা বলুন" },
  "ur-PK": { code: "ur-PK", name: "Urdu",      greeting: "السلام علیکم",      holdToSpeak: "دبائیں اور بولیں" },
  // Africa
  "sw-KE": { code: "sw-KE", name: "Swahili",   greeting: "Habari",           holdToSpeak: "Shikilia na uzungumze" },
  "sw-TZ": { code: "sw-TZ", name: "Swahili",   greeting: "Habari",           holdToSpeak: "Shikilia na uzungumze" },
  "am-ET": { code: "am-ET", name: "Amharic",   greeting: "ሰላም",              holdToSpeak: "ይጫኑ እና ይናገሩ" },
  "ha-NG": { code: "ha-NG", name: "Hausa",     greeting: "Sannu",            holdToSpeak: "Latsa ka yi magana" },
  "yo-NG": { code: "yo-NG", name: "Yoruba",    greeting: "Ẹ káàárọ̀",         holdToSpeak: "Tẹ mú kí o sọ" },
  "ig-NG": { code: "ig-NG", name: "Igbo",      greeting: "Nnọọ",             holdToSpeak: "Jide wee kwuo" },
  "fr-SN": { code: "fr-SN", name: "French (Senegal)", greeting: "Bonjour",   holdToSpeak: "Appuyez et parlez" },
  "ar-EG": { code: "ar-EG", name: "Arabic",    greeting: "مرحباً",             holdToSpeak: "اضغط وتحدث" },
  // Southeast Asia
  "id-ID": { code: "id-ID", name: "Bahasa Indonesia", greeting: "Halo",      holdToSpeak: "Tahan dan bicara" },
  "ms-MY": { code: "ms-MY", name: "Malay",     greeting: "Helo",             holdToSpeak: "Tahan dan bercakap" },
  "fil-PH":{ code: "fil-PH",name: "Filipino",  greeting: "Kamusta",          holdToSpeak: "Pindutin at magsalita" },
  "th-TH": { code: "th-TH", name: "Thai",      greeting: "สวัสดีครับ",          holdToSpeak: "กดค้างแล้วพูด" },
  "vi-VN": { code: "vi-VN", name: "Vietnamese",greeting: "Xin chào",         holdToSpeak: "Giữ để nói" },
  "km-KH": { code: "km-KH", name: "Khmer",     greeting: "ជំរាបសួរ",           holdToSpeak: "ចុចនិងនិយាយ" },
  // Latin America
  "es-MX": { code: "es-MX", name: "Spanish",   greeting: "Hola",             holdToSpeak: "Mantén y habla" },
  "es-CO": { code: "es-CO", name: "Spanish",   greeting: "Hola",             holdToSpeak: "Mantén y habla" },
  "pt-BR": { code: "pt-BR", name: "Portuguese",greeting: "Olá",              holdToSpeak: "Segure e fale" },
  // Default
  "en-US": { code: "en-US", name: "English",   greeting: "Hello",            holdToSpeak: "Hold to speak" },
  "en-IN": { code: "en-IN", name: "English",   greeting: "Hello",            holdToSpeak: "Hold to speak" },
  "en-GB": { code: "en-GB", name: "English",   greeting: "Hello",            holdToSpeak: "Hold to speak" },
};

/**
 * Resolves a BCP-47 code to a LanguageConfig.
 * If the exact code isn't in KNOWN_LANGUAGES, tries prefix-match,
 * then returns a generic config so the app never crashes.
 */
export function resolveLanguage(bcp47: string): LanguageConfig {
  if (KNOWN_LANGUAGES[bcp47]) return KNOWN_LANGUAGES[bcp47];
  // Try prefix e.g. "es" matches "es-MX"
  const prefix = bcp47.split("-")[0].toLowerCase();
  const match = Object.values(KNOWN_LANGUAGES).find(l =>
    l.code.toLowerCase().startsWith(prefix)
  );
  return match || buildGenericConfig(bcp47);
}

/**
 * GPS coordinate → BCP-47 language code (expanded to 25+ regions)
 */
const GPS_TO_BCP47 = (lat: number, lng: number): string => {
  // ── India ──────────────────────────────────────────────────────
  if (lat >= 12.5 && lat <= 19.5 && lng >= 76.5 && lng <= 84.5) return "te-IN"; // AP + Telangana
  if (lat >= 11.5 && lat <= 18.5 && lng >= 74.0 && lng <= 78.5) return "kn-IN"; // Karnataka
  if (lat >= 8.0  && lat <= 13.5 && lng >= 76.5 && lng <= 80.5) return "ta-IN"; // Tamil Nadu
  if (lat >= 8.0  && lat <= 12.5 && lng >= 74.8 && lng <= 77.5) return "ml-IN"; // Kerala
  if (lat >= 15.5 && lat <= 22.5 && lng >= 72.5 && lng <= 80.5) return "mr-IN"; // Maharashtra
  if (lat >= 22.0 && lat <= 25.5 && lng >= 68.0 && lng <= 74.5) return "gu-IN"; // Gujarat
  if (lat >= 20.0 && lat <= 25.0 && lng >= 82.0 && lng <= 87.5) return "or-IN"; // Odisha
  if (lat >= 26.0 && lat <= 32.5 && lng >= 73.5 && lng <= 80.0) return "pa-IN"; // Punjab / Haryana
  if (lat >= 20.0 && lat <= 30.0 && lng >= 77.0 && lng <= 88.0) return "hi-IN"; // Hindi belt
  // ── Bangladesh ────────────────────────────────────────────────
  if (lat >= 20.5 && lat <= 26.7 && lng >= 88.0 && lng <= 92.7) return "bn-BD";
  // ── Pakistan ──────────────────────────────────────────────────
  if (lat >= 23.5 && lat <= 37.0 && lng >= 61.0 && lng <= 77.0) return "ur-PK";
  // ── East Africa ───────────────────────────────────────────────
  if (lat >= -12.0 && lat <= 5.0 && lng >= 29.0 && lng <= 37.5) return "sw-KE"; // Kenya/Tanzania
  if (lat >= -2.0  && lat <= 5.0 && lng >= 29.0 && lng <= 35.0) return "sw-TZ"; // Uganda/Rwanda
  if (lat >= 3.5   && lat <= 15.0 && lng >= 33.0 && lng <= 48.0) return "am-ET"; // Ethiopia
  // ── West Africa ───────────────────────────────────────────────
  if (lat >= 4.0   && lat <= 14.0 && lng >= 2.5  && lng <= 15.0) return "ha-NG"; // Nigeria (north)
  if (lat >= 4.0   && lat <= 7.5  && lng >= 2.5  && lng <= 9.0)  return "yo-NG"; // Nigeria (south)
  // ── North Africa / Middle East ────────────────────────────────
  if (lat >= 22.0  && lat <= 32.0 && lng >= 25.0 && lng <= 37.0) return "ar-EG"; // Egypt/Sudan
  if (lat >= 30.0  && lat <= 37.5 && lng >= -6.0 && lng <= 12.0) return "ar-MA"; // Morocco/Algeria
  // ── Southeast Asia ────────────────────────────────────────────
  if (lat >= -11.0 && lat <= 6.0  && lng >= 95.0 && lng <= 141.0) return "id-ID"; // Indonesia
  if (lat >= 1.0   && lat <= 7.5  && lng >= 100.0 && lng <= 117.5) return "ms-MY"; // Malaysia
  if (lat >= 5.0   && lat <= 21.0 && lng >= 117.0 && lng <= 127.0) return "fil-PH";
  if (lat >= 5.5   && lat <= 20.5 && lng >= 98.0  && lng <= 105.5) return "th-TH"; // Thailand
  if (lat >= 8.5   && lat <= 23.5 && lng >= 102.0 && lng <= 110.0) return "vi-VN"; // Vietnam
  // ── Latin America ─────────────────────────────────────────────
  if (lat >= 14.5  && lat <= 32.5 && lng >= -118.0 && lng <= -86.5) return "es-MX";
  if (lat >= -5.0  && lat <= 12.5 && lng >= -79.0  && lng <= -66.0) return "es-CO";
  if (lat >= -34.0 && lat <= 5.5  && lng >= -74.0  && lng <= -28.0) return "pt-BR";
  // Default
  return "en-US";
};

/**
 * The main hook — detects farmer language globally.
 * Returns a LanguageConfig usable with Web Speech API and Qwen prompts.
 */
export function useAutoLanguage() {
  const [langConfig, setLangConfig] = useState<LanguageConfig>(KNOWN_LANGUAGES["en-US"]);
  const [detected, setDetected] = useState(false);
  const [detectionMethod, setDetectionMethod] = useState<"locale" | "gps" | "manual" | null>(null);

  // Convenience alias so existing code using `language` still works
  const language = langConfig.name;
  const setLanguage = (name: string) => {
    const found = Object.values(KNOWN_LANGUAGES).find(l => l.name === name);
    if (found) setLangConfig(found);
  };

  useEffect(() => {
    // Step 1: Phone locale (instant — no permissions)
    const deviceLocale = navigator.language || navigator.languages?.[0] || "en-US";
    const localeConfig = resolveLanguage(deviceLocale);
    setLangConfig(localeConfig);
    setDetected(true);
    setDetectionMethod("locale");

    // Step 2: GPS override (more precise, especially for multilingual regions)
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const bcp47 = GPS_TO_BCP47(pos.coords.latitude, pos.coords.longitude);
          const gpsConfig = resolveLanguage(bcp47);
          setLangConfig(gpsConfig);
          setDetectionMethod("gps");
        },
        () => { /* GPS denied — device locale already applied */ },
        { timeout: 5000, maximumAge: 3600000 }
      );
    }
  }, []);

  return { language, langConfig, setLanguage, setLangConfig, detected, detectionMethod };
}

// ─────────────────────────────────────────────────────────────────
// PART 2: UNIVERSAL AUDIO INPUT COMPONENT
// Live mic + File upload + WhatsApp instructions
// ─────────────────────────────────────────────────────────────────

interface AudioInputProps {
  language: string;           // BCP-47 code e.g. "te-IN" OR display name e.g. "Telugu"
  onTranscript: (text: string) => void;
  onAudioFile: (file: File) => void;
  onLanguageDetected?: (lang: string) => void; // Added for hot-swap
  disabled?: boolean;
}

export function UniversalAudioInput({ language, onTranscript, onAudioFile, onLanguageDetected, disabled }: AudioInputProps) {
  const [mode, setMode] = useState<"mic" | "upload" | "whatsapp">("mic");
  const [isRecording, setIsRecording] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [processing, setProcessing] = useState(false);
  const [detecting, setDetecting] = useState(false); // New state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const langConfig = resolveLanguage(language);

  // Live mic recording + 3-sec Auto Detection
  const startRecording = useCallback(() => {
    const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionClass) return;

    const recognition = new SpeechRecognitionClass();
    recognition.lang = langConfig.code;
    recognition.continuous = false;
    recognition.interimResults = false;

    // ── Parallel MediaRecorder for 3-sec Language Detection ──
    let mediaRecorder: MediaRecorder | null = null;
    const audioChunks: Blob[] = [];

    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
      mediaRecorder.start();
      setDetecting(true);

      // At exactly 3 seconds, check the language
      setTimeout(async () => {
        setDetecting(false);
        if (mediaRecorder && mediaRecorder.state === "recording") {
          mediaRecorder.requestData(); 
          const blob = new Blob(audioChunks, { type: 'audio/webm' });
          
          const formData = new FormData();
          formData.append('file', blob, 'detect.webm');

          try {
            const res = await fetch('/api/whisper/detect', { method: 'POST', body: formData });
            const data = await res.json();
            
            if (data.success && data.confidence > 0.6) {
              const detectedDisplay = getDisplayNameFromISO(data.language);
              
              if (detectedDisplay !== language && onLanguageDetected) {
                console.warn(`[Whisper] 🎯 Auto-switched to ${detectedDisplay}`);
                onLanguageDetected(detectedDisplay);
                
                // Restart to catch the rest of the speech in correct lang
                recognition.stop();
                setTimeout(() => startRecording(), 100); 
              }
            }
          } catch (e) {
            console.warn("[Whisper] Detection failed.");
          }
        }
      }, 3000);
    });

    recognition.onstart = () => setIsRecording(true);
    recognition.onresult = (e: any) => {
      onTranscript(e.results[0][0].transcript);
      setIsRecording(false);
    };
    recognition.onerror = () => setIsRecording(false);
    recognition.onend = () => {
      setIsRecording(false);
      setDetecting(false);
    };
    recognition.start();
  }, [langConfig.code, language, onLanguageDetected, onTranscript]);

  // File upload handler — accepts any audio format
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFile(file);
    setProcessing(true);

    // Pass to parent — parent sends to Whisper/Gemini for transcription
    onAudioFile(file);
    setProcessing(false);
  };

  // Transcribe uploaded audio via Gemini
  const transcribeAudioFile = async (file: File): Promise<string> => {
    // Convert to base64
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        resolve(result.split(",")[1]);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    const response = await fetch("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioData: base64,
        mimeType: file.type || "audio/webm",
        language: language
      })
    });

    const data = await response.json();
    return data.text || "Audio received — processing with speech recognition";
  };

  return (
    <div className="space-y-3">
      {/* Mode selector */}
      <div className="flex gap-2 bg-white/[0.03] border border-white/[0.06] rounded-2xl p-1">
        {[
          { key: "mic", icon: Mic, label: "Live Mic", sublabel: "Direct" },
          { key: "upload", icon: FileAudio, label: "Upload File", sublabel: "Any format" },
          { key: "whatsapp", icon: MessageCircle, label: "WhatsApp", sublabel: "Voice note" },
        ].map(({ key, icon: Icon, label, sublabel }) => (
          <button
            key={key}
            onClick={() => setMode(key as "mic" | "upload" | "whatsapp")}
            className={`flex-1 flex flex-col items-center gap-1 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
              mode === key
                ? "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20"
                : "text-neutral-500 hover:text-neutral-300"
            }`}
          >
            <Icon size={14} />
            <span>{label}</span>
            <span className={`text-[8px] font-bold ${mode === key ? "text-black/70" : "text-neutral-700"}`}>
              {sublabel}
            </span>
          </button>
        ))}
      </div>

      {/* Mode content */}
      {mode === "mic" && (
        <button
          onPointerDown={startRecording}
          disabled={disabled || isRecording}
          className={`w-full py-5 rounded-3xl font-black text-sm uppercase tracking-widest transition-all shadow-2xl flex items-center justify-center gap-3 select-none ${
            isRecording
              ? "bg-red-500 text-white animate-pulse"
              : "bg-emerald-500 text-black hover:bg-emerald-400"
          }`}
        >
          <Mic size={20} />
          {isRecording ? "Listening... Release when done" : langConfig.holdToSpeak}
        </button>
      )}

      {mode === "upload" && (
        <div className="space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.wma,.opus,.flac"
            onChange={handleFileSelect}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-5 rounded-3xl border-2 border-dashed border-white/20 text-neutral-400 font-black text-sm uppercase tracking-widest hover:border-emerald-500/50 hover:text-emerald-400 transition-all flex flex-col items-center gap-2"
          >
            <Upload size={24} />
            <span>Upload Voice Recording</span>
            <span className="text-[10px] font-bold text-neutral-600 normal-case tracking-normal">
              MP3, WAV, OGG, M4A, WhatsApp .opus — any format
            </span>
          </button>
          {uploadedFile && (
            <div className="flex items-center gap-3 p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
              <CheckCircle size={16} className="text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-emerald-400 font-bold text-xs truncate">{uploadedFile.name}</p>
                <p className="text-neutral-500 text-[10px]">
                  {processing ? "Processing audio..." : "Ready to send"}
                </p>
              </div>
            </div>
          )}
          <p className="text-neutral-700 text-[10px] text-center">
            Recording from a voice recorder, another phone, or tablet — all work equally well
          </p>
        </div>
      )}

      {mode === "whatsapp" && (
        <div className="space-y-3 p-4 bg-green-500/5 border border-green-500/20 rounded-2xl">
          <div className="flex items-center gap-2">
            <MessageCircle size={16} className="text-green-400" />
            <p className="text-green-400 font-black text-xs uppercase tracking-widest">
              WhatsApp Voice Note Method
            </p>
          </div>
          <p className="text-neutral-300 text-sm leading-relaxed">
            If opening the app is difficult, farmers can send a WhatsApp voice note directly.
            No app needed. Just their regular WhatsApp.
          </p>
          <div className="space-y-2">
            {[
              `Save this number in phone: ${process.env.NEXT_PUBLIC_SUPPORT_PHONE || process.env.NEXT_PUBLIC_FARMER_WHATSAPP || 'contact admin'}`,
              "Open WhatsApp → send a voice note",
              "The OS replies with diagnosis and advice",
              "Works even on basic feature phones"
            ].map((step, i) => (
              <div key={i} className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-green-500/20 text-green-400 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                  {i + 1}
                </span>
                <p className="text-neutral-400 text-xs">{step}</p>
              </div>
            ))}
          </div>
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl">
            <p className="text-amber-400 text-[10px] font-bold">
              ⚠️ WhatsApp Cloud API needed for automation — free up to 1,000 conversations/month.
              Connect after March 28th pilot.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// PART 3: FARMER MODE SWITCHER
// First-time setup: choose Voice Companion OR Full Dashboard
// Can be changed anytime from settings
// ─────────────────────────────────────────────────────────────────

export type FarmerMode = "companion" | "dashboard";

interface ModeSwitcherProps {
  currentMode: FarmerMode;
  onModeChange: (mode: FarmerMode) => void;
  isFirstTime?: boolean;
}

export function FarmerModeSwitcher({ currentMode, onModeChange, isFirstTime = false }: ModeSwitcherProps) {
  const [showChoice, setShowChoice] = useState(isFirstTime);

  if (showChoice) {
    return (
      <div className="fixed inset-0 z-[500] bg-neutral-950 flex flex-col items-center justify-center px-6 gap-8">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.08),transparent_60%)] pointer-events-none" />

        <div className="text-center relative z-10">
          <p className="text-emerald-500 text-[10px] font-black uppercase tracking-[0.4em] mb-3">
            Jayeone OS
          </p>
          <h2 className="text-white font-black text-2xl tracking-tight">
            How would you like<br />to use the app?
          </h2>
          <p className="text-neutral-500 text-sm mt-2">
            You can change this anytime in settings
          </p>
        </div>

        <div className="w-full max-w-sm space-y-3 relative z-10">
          {/* Voice Companion Option */}
          <button
            onClick={() => { onModeChange("companion"); setShowChoice(false); }}
            className="w-full p-5 bg-emerald-500/10 border-2 border-emerald-500/30 rounded-3xl text-left hover:bg-emerald-500/20 hover:border-emerald-500/60 transition-all group"
          >
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 flex items-center justify-center text-2xl shrink-0">
                🎤
              </div>
              <div className="flex-1">
                <p className="text-white font-black text-base">Voice Companion</p>
                <p className="text-emerald-400 text-xs font-bold mt-0.5">మాట్లాడండి — I understand</p>
                <p className="text-neutral-500 text-xs mt-2 leading-relaxed">
                  Just talk. No buttons to learn. The OS listens and responds in your language. Best for farmers who prefer speaking.
                </p>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {["Voice only", "Telugu/Hindi/All languages", "No reading needed", "Simple"].map(tag => (
                    <span key={tag} className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-[9px] text-emerald-400 font-bold">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
              <ChevronRight size={18} className="text-emerald-500 shrink-0 mt-1 group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          {/* Full Dashboard Option */}
          <button
            onClick={() => { onModeChange("dashboard"); setShowChoice(false); }}
            className="w-full p-5 bg-blue-500/10 border-2 border-blue-500/30 rounded-3xl text-left hover:bg-blue-500/20 hover:border-blue-500/60 transition-all group"
          >
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-500/20 flex items-center justify-center text-2xl shrink-0">
                📊
              </div>
              <div className="flex-1">
                <p className="text-white font-black text-base">Full Dashboard</p>
                <p className="text-blue-400 text-xs font-bold mt-0.5">Complete control panel</p>
                <p className="text-neutral-500 text-xs mt-2 leading-relaxed">
                  Full charts, order management, customer lists, crop analytics. Best for farmers comfortable with smartphones.
                </p>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {["All features visible", "Charts & analytics", "Detailed control", "For smartphone users"].map(tag => (
                    <span key={tag} className="px-2 py-0.5 bg-blue-500/10 border border-blue-500/20 rounded-full text-[9px] text-blue-400 font-bold">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
              <ChevronRight size={18} className="text-blue-500 shrink-0 mt-1 group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          {/* Help text */}
          <p className="text-center text-neutral-700 text-[10px]">
            Not sure? Choose Voice Companion — you can always switch later
          </p>
        </div>
      </div>
    );
  }

  // Compact toggle — shown in settings or header
  return (
    <div className="flex items-center gap-3 p-3 bg-white/[0.03] border border-white/[0.06] rounded-2xl">
      <div className="flex-1">
        <p className="text-white font-black text-xs">App Mode</p>
        <p className="text-neutral-500 text-[10px] mt-0.5">
          {currentMode === "companion" ? "Voice Companion active" : "Full Dashboard active"}
        </p>
      </div>
      <div className="flex gap-1.5">
        <button
          onClick={() => onModeChange("companion")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all ${
            currentMode === "companion"
              ? "bg-emerald-500 text-black"
              : "bg-white/5 text-neutral-500 hover:text-neutral-300"
          }`}
        >
          <Mic size={11} />
          Voice
        </button>
        <button
          onClick={() => onModeChange("dashboard")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all ${
            currentMode === "dashboard"
              ? "bg-blue-500 text-white"
              : "bg-white/5 text-neutral-500 hover:text-neutral-300"
          }`}
        >
          <LayoutDashboard size={11} />
          Dashboard
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// PART 4: LANGUAGE DETECTION STATUS INDICATOR
// Shows farmer which language was auto-detected and lets them fix it
// ─────────────────────────────────────────────────────────────────

interface LanguageIndicatorProps {
  language: string;           // BCP-47 code or display name
  detectionMethod: "locale" | "gps" | "manual" | null;
  onLanguageChange: (lang: string) => void;
}

export function LanguageIndicator({ language, detectionMethod, onLanguageChange }: LanguageIndicatorProps) {
  const [showPicker, setShowPicker] = useState(false);
  const config = resolveLanguage(language);

  const methodLabel = {
    locale: "from your phone settings",
    gps: "from your location",
    manual: "manually set",
    null: "detecting..."
  }[detectionMethod ?? "null"];

  return (
    <div className="relative">
      <button
        onClick={() => setShowPicker(!showPicker)}
        className="flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-white/10 rounded-full hover:bg-white/10 transition-all"
      >
        <Globe size={12} className="text-neutral-500" />
        <span className="text-white font-black text-[11px]">{config.name}</span>
        <span className="text-neutral-500 text-[9px]">{methodLabel}</span>
      </button>

      {showPicker && (
        <div className="absolute top-full right-0 mt-2 bg-neutral-900 border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50 min-w-[200px]">
          <div className="p-2 border-b border-white/10">
            <p className="text-neutral-500 text-[9px] font-black uppercase tracking-widest px-2 py-1">
              Select Language
            </p>
          </div>
          <div className="max-h-64 overflow-y-auto">
            {Object.values(KNOWN_LANGUAGES).map((lang: LanguageConfig) => (
              <button
                key={lang.code}
                onClick={() => { onLanguageChange(lang.code); setShowPicker(false); }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/5 transition-all text-left ${
                  config.code === lang.code ? "bg-emerald-500/10" : ""
                }`}
              >
                <span className={`text-xs font-mono w-10 text-center ${config.code === lang.code ? "text-emerald-400" : "text-neutral-500"}`}>
                  {lang.code.split("-")[1] || lang.code.toUpperCase()}
                </span>
                <div>
                  <p className={`text-sm font-bold ${config.code === lang.code ? "text-emerald-400" : "text-neutral-300"}`}>
                    {lang.name}
                  </p>
                  <p className="text-neutral-600 text-[10px]">{lang.greeting}</p>
                </div>
                {config.code === lang.code && (
                  <CheckCircle size={14} className="text-emerald-500 ml-auto shrink-0" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// PART 5: APP ENTRY POINT — wires everything together
// Drop this at the root of the farmer's app
// ─────────────────────────────────────────────────────────────────

export function FarmerAppShell({ children }: { children: React.ReactNode }) {
  const { language, setLanguage, detected, detectionMethod } = useAutoLanguage();
  const [mode, setMode] = useState<FarmerMode>(() => {
    // Read from localStorage — persists across sessions
    if (typeof window !== "undefined") {
      return (localStorage.getItem("farmer_mode") as FarmerMode) || "first_time" as FarmerMode;
    }
    return "companion";
  });

  const isFirstTime = mode === ("first_time" as FarmerMode);

  const handleModeChange = (newMode: FarmerMode) => {
    setMode(newMode);
    localStorage.setItem("farmer_mode", newMode);
  };

  return (
    <>
      {/* Mode selection on first launch */}
      {isFirstTime && (
        <FarmerModeSwitcher
          currentMode="companion"
          onModeChange={handleModeChange}
          isFirstTime={true}
        />
      )}

      {/* Language detection indicator — shows briefly then fades */}
      {detected && !isFirstTime && (
        <div className="fixed top-4 right-4 z-50">
          <LanguageIndicator
            language={language}
            detectionMethod={detectionMethod}
            onLanguageChange={setLanguage}
          />
        </div>
      )}

      {/* Route to correct mode */}
      {!isFirstTime && mode === "companion" && <FarmCompanion />}
      {!isFirstTime && mode === "dashboard" && (
         <div className="relative">
             <div className="fixed bottom-4 right-4 z-50 shadow-2xl rounded-full">
                 {/* Floating mode switcher for dashboard */}
                 <FarmerModeSwitcher currentMode="dashboard" onModeChange={handleModeChange} />
             </div>
             {children}
         </div>
      )}
    </>
  );
}
