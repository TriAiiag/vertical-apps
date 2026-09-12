"use client";
/**
 * FloatingMic — Persistent voice-input button.
 * Ported from apps/JayeoneOS-Native/src/components/ui/FloatingMic.tsx
 * (M-3, issue #44 — props contract identical: onPress / isRecording / hidden).
 *
 * Port notes (evidence-based, see PR):
 * - The original references the `.floating-mic` CSS class, which is defined
 *   nowhere in the repo (repo-wide grep: the only hit is the component's own
 *   cn() string; Native's index.css defines only --shadow-mic). The documented
 *   visual contract — sun-gold 48x48 circle, 3px white border, mic shadow,
 *   pulse-when-recording — is realized here with Tailwind utilities so it
 *   actually renders in os-gateway. The class name is kept for parity.
 * - Positioning is owned by the PARENT (fixed bottom-right on the storefront,
 *   inline in the CartDrawer header) — the original's position was carried by
 *   the undefined CSS class, so the component stays purely presentational.
 */
import { Mic } from "lucide-react";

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
      type="button"
      onClick={onPress}
      aria-label={isRecording ? "Stop recording" : "Tap to speak"}
      data-testid="floating-mic"
      className={[
        "floating-mic",
        "flex h-12 w-12 shrink-0 items-center justify-center rounded-full",
        "border-[3px] border-white",
        isRecording ? "bg-red-500 text-white animate-pulse" : "bg-amber-400 text-amber-950",
        "shadow-[0_4px_12px_rgba(0,0,0,0.25)]",
        "transition-transform active:scale-90",
      ].join(" ")}
    >
      <Mic className="h-5 w-5" fill={isRecording ? "white" : "currentColor"} />
    </button>
  );
}
