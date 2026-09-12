"use client";
/**
 * useVoiceCommand — Web Speech API hook for the storefront voice cart.
 * Adapted from apps/os-gateway/src/components/shared/_hooks/useVoiceRecognition.ts
 * (M-3, issue #44): same Telugu→te-IN language mapping and recognition
 * lifecycle; companion-chat coupling (CompanionState / addMessage /
 * processInput / Whisper auto-detect) removed for standalone store use;
 * te-IN is the DEFAULT for the E3 Telugu-first pilot.
 *
 * Browser support contract matches the original: Chrome on Android
 * (SpeechRecognition / webkitSpeechRecognition). Everything else
 * fail-closes to a `voice_unsupported` error the UI can surface.
 */
import { useState, useRef, useCallback, useEffect } from "react";

export type VoiceLang = "Telugu" | "Hindi" | "Kannada" | "English";

const LANG_TO_ISO: Record<VoiceLang, string> = {
  Telugu: "te-IN",
  Hindi: "hi-IN",
  Kannada: "kn-IN",
  English: "en-IN",
};

export type VoiceErrorCode = "voice_unsupported" | "voice_error";

interface UseVoiceCommandOptions {
  /** Recognition language — defaults to Telugu (te-IN) for the E3 pilot. */
  language?: VoiceLang;
  /** Called with the final transcript when recognition completes. */
  onTranscript: (transcript: string) => void;
  /** Called once when the browser has no SpeechRecognition support. */
  onUnsupported?: () => void;
}

export function useVoiceCommand({
  language = "Telugu",
  onTranscript,
  onUnsupported,
}: UseVoiceCommandOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [voiceError, setVoiceError] = useState<VoiceErrorCode | null>(null);
  const recognitionRef = useRef<any>(null);

  // Keep the callbacks fresh without re-creating the recognizer.
  const onTranscriptRef = useRef(onTranscript);
  const onUnsupportedRef = useRef(onUnsupported);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onUnsupportedRef.current = onUnsupported;
  });

  const startListening = useCallback(() => {
    const SpeechRecognitionClass =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      setVoiceError("voice_unsupported");
      onUnsupportedRef.current?.();
      return;
    }
    if (recognitionRef.current) return; // already listening

    const recognition = new SpeechRecognitionClass();
    recognition.lang = LANG_TO_ISO[language];
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsRecording(true);
      setVoiceError(null);
    };

    recognition.onresult = (event: any) => {
      const transcript = String(event.results?.[0]?.[0]?.transcript || "").trim();
      if (transcript) onTranscriptRef.current(transcript);
    };

    recognition.onerror = () => {
      setVoiceError("voice_error");
      setIsRecording(false);
      recognitionRef.current = null;
    };

    recognition.onend = () => {
      setIsRecording(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [language]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setIsRecording(false);
  }, []);

  return { isRecording, voiceError, startListening, stopListening };
}
