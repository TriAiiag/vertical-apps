"use client";
/**
 * FloatingMic — Persistent voice-input button (bottom-right, above nav).
 * Drop into: apps/JayeoneOS-Native/components/ui/FloatingMic.tsx
 *
 * Sun-gold circular button, 48x48px, border-3 white, shadow-mic.
 * Used for: voice notes, voice commands (Ask AI walkie-talkie).
 */
import { Mic } from "lucide-react";
import { cn } from "../../lib/utils";

interface FloatingMicProps {
  onPress?: () => void;
  /** When recording, pulse the mic */
  isRecording?: boolean;
  /** Hide the mic (e.g. on camera viewfinder) */
  hidden?: boolean;
}

export function FloatingMic({
  onPress,
  isRecording = false,
  hidden = false,
}: FloatingMicProps) {
  if (hidden) return null;

  return (
    <button
      onClick={onPress}
      aria-label={isRecording ? "Stop recording" : "Hold to speak"}
      className={cn(
        "floating-mic",
        isRecording && "animate-pulse-dot bg-alert-red"
      )}
    >
      <Mic className="h-5 w-5" fill={isRecording ? "white" : "currentColor"} />
    </button>
  );
}
