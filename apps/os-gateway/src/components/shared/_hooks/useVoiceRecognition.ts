import { useState, useRef, useCallback } from "react";
import { getDisplayNameFromISO } from "@/lib/ai/language-utils";
import { CompanionState, CompanionAction } from "../_utils/farm-companion.utils";

interface UseVoiceProps {
  language: "Telugu" | "Hindi" | "Kannada" | "English";
  setLanguage: (lang: "Telugu" | "Hindi" | "Kannada" | "English") => void;
  state: CompanionState;
  setState: React.Dispatch<React.SetStateAction<CompanionState>>;
  addMessage: (role: "farmer" | "companion", text: string, action?: CompanionAction) => void;
  processInput: (text: string) => void;
}

export function useVoiceRecognition({ language, setLanguage, setState, addMessage, processInput }: UseVoiceProps) {
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<any>(null);

  const startListening = useCallback((langOverride?: string) => {
    if (!("webkitSpeechRecognition" in window || "SpeechRecognition" in window)) {
      console.warn("Voice not supported on this browser. Please use Chrome on Android.");
      return;
    }

    const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognitionClass();

    const activeLang = langOverride || language;
    recognition.lang =
      activeLang === "Telugu" ? "te-IN" : activeLang === "Hindi" ? "hi-IN" : activeLang === "Kannada" ? "kn-IN" : "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;

    let mediaRecorder: MediaRecorder | null = null;
    let mediaStream: MediaStream | null = null;
    const audioChunks: Blob[] = [];

    const cleanupMicrophone = () => {
      if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
      }
    };

    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      mediaStream = stream;
      mediaRecorder = new MediaRecorder(stream);
      
      let processedFirstChunk = false;
      mediaRecorder.ondataavailable = async (e) => {
        audioChunks.push(e.data);
        if (!processedFirstChunk && audioChunks.length > 0) {
          processedFirstChunk = true;
          const blob = new Blob(audioChunks, { type: "audio/webm" });
          const formData = new FormData();
          formData.append("file", blob, "detect.webm");

          try {
            const res = await fetch("/api/whisper/detect", {
              method: "POST",
              body: formData,
            });
            const data = await res.json();

            if (data.success && data.isReliable) {
              const detectedDisplay = getDisplayNameFromISO(data.language);
              if (detectedDisplay !== language) {
                console.warn(`[Whisper] 🎯 Auto-switched to ${detectedDisplay}`);
                setLanguage(detectedDisplay as any);
                recognition.stop();
                setTimeout(() => startListening(detectedDisplay), 100);
              }
            }
          } catch (e) {
            console.warn("[Whisper] Detection failed, continuing with current language.");
          }
        }
      };
      
      mediaRecorder.start();

      setTimeout(() => {
        if (mediaRecorder && mediaRecorder.state === "recording") {
          mediaRecorder.requestData();
        }
      }, 3000);
    }).catch(e => console.warn("Failed to get microphone stream", e));

    recognition.onstart = () => {
      setState("listening");
      setIsRecording(true);
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setState("thinking");
      setIsRecording(false);
      if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
      cleanupMicrophone();
      addMessage("farmer", transcript);
      processInput(transcript);
    };

    recognition.onerror = () => {
      setState("idle");
      setIsRecording(false);
      if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
      cleanupMicrophone();
    };

    recognition.onend = () => {
      setIsRecording(false);
      if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
      cleanupMicrophone();
      setState(prev => prev === "listening" ? "idle" : prev);
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [language, setLanguage, setState, addMessage, processInput]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setIsRecording(false);
    setState("thinking");
  }, [setState]);

  return { isRecording, startListening, stopListening };
}
