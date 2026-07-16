"use client";
/**
 * Viewfinder — 3-tap crop diagnostic camera viewfinder.
 * Drop into: apps/JayeoneOS-Native/components/ui/Viewfinder.tsx
 *
 * Green corner brackets, 3-step progress dots (Top → Underside → Stem),
 * shutter + voice-note buttons.
 */
import { Camera, Mic } from "lucide-react";
import { cn } from "../../lib/utils";

type CaptureStep = 1 | 2 | 3;

interface ViewfinderProps {
  currentStep: CaptureStep;
  onShutter?: () => void;
  onVoiceNote?: () => void;
  /** Leaf image URL or null for placeholder */
  leafImageUrl?: string | null;
}

const STEP_LABELS: Record<CaptureStep, string> = {
  1: "Step 1: Leaf Top",
  2: "Step 2: Leaf Underside",
  3: "Step 3: Stem",
};

export function Viewfinder({
  currentStep,
  onShutter,
  onVoiceNote,
  leafImageUrl = null,
}: ViewfinderProps) {
  return (
    <div className="relative mb-3 aspect-[3/4] overflow-hidden rounded-card bg-[#0a0a0a]">
      {/* Leaf background */}
      {leafImageUrl ? (
        <img
          src={leafImageUrl}
          alt="Leaf capture"
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#2d5016] to-[#4a7c2c] opacity-70">
          <span className="absolute left-1/2 top-[30%] -translate-x-1/2 -translate-y-1/2 text-[100px] opacity-50">
            🌿
          </span>
        </div>
      )}

      {/* Bottom gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

      {/* Step progress dots */}
      <div className="absolute left-1/2 top-4 z-[5] flex -translate-x-1/2 gap-1.5">
        {[1, 2, 3].map((step) => (
          <div
            key={step}
            className={cn(
              "h-2 w-2 rounded-full",
              step < currentStep && "bg-white",
              step === currentStep && "bg-emerald",
              step > currentStep && "bg-white/40"
            )}
          />
        ))}
      </div>

      {/* Step label */}
      <div className="absolute left-1/2 top-9 z-[5] -translate-x-1/2 whitespace-nowrap rounded-pill bg-black/50 px-2.5 py-1 text-[10px] font-semibold text-white">
        {STEP_LABELS[currentStep]}
      </div>

      {/* Green corner brackets */}
      <div className="absolute left-[15%] top-[20%] h-7 w-7 rounded-tl-lg border-l-2 border-t-2 border-emerald" />
      <div className="absolute right-[15%] top-[20%] h-7 w-7 rounded-tr-lg border-r-2 border-t-2 border-emerald" />
      <div className="absolute bottom-[25%] left-[15%] h-7 w-7 rounded-bl-lg border-b-2 border-l-2 border-emerald" />
      <div className="absolute bottom-[25%] right-[15%] h-7 w-7 rounded-br-lg border-b-2 border-r-2 border-emerald" />

      {/* Shutter button */}
      <button
        onClick={onShutter}
        aria-label="Capture photo"
        className="absolute bottom-4 left-1/2 z-[5] flex h-[60px] w-[60px] -translate-x-1/2 items-center justify-center rounded-full border-4 border-emerald bg-white"
      >
        <Camera className="h-6 w-6 text-emerald" />
      </button>

      {/* Voice note button */}
      <button
        onClick={onVoiceNote}
        aria-label="Record voice note"
        className="absolute bottom-6 right-4 z-[5] flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-gold"
      >
        <Mic className="h-5 w-5 text-white" />
      </button>
    </div>
  );
}

/**
 * StepTabs — 3-step capture progress indicator (below viewfinder).
 */
export function StepTabs({ currentStep }: { currentStep: CaptureStep }) {
  const steps = [
    { num: 1 as CaptureStep, label: "Top", desc: "done" },
    { num: 2 as CaptureStep, label: "Underside", desc: "capturing" },
    { num: 3 as CaptureStep, label: "Stem", desc: "pending" },
  ];

  return (
    <div className="mb-3.5 flex gap-1.5">
      {steps.map((s) => {
        const isDone = s.num < currentStep;
        const isActive = s.num === currentStep;
        return (
          <div
            key={s.num}
            className={cn(
              "flex-1 rounded-lg p-2 text-center",
              isDone && "bg-white/10",
              isActive && "bg-emerald",
              !isDone && !isActive && "bg-white/5"
            )}
          >
            <div
              className={cn(
                "text-[9px]",
                isActive ? "text-white/80" : isDone ? "text-white/50" : "text-white/30"
              )}
            >
              {s.label}
            </div>
            <div
              className={cn(
                "text-[11px] font-bold",
                isActive ? "text-white" : isDone ? "text-white" : "text-white/30"
              )}
            >
              {isDone ? "✓ Done" : isActive ? "Capturing" : "Pending"}
            </div>
          </div>
        );
      })}
    </div>
  );
}
