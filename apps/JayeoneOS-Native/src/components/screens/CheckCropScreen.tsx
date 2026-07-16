"use client";
/**
 * CheckCropScreen — 3-tap crop diagnostic camera viewfinder (Modal)
 * Drop into: apps/JayeoneOS-Native/components/screens/CheckCropScreen.tsx
 *
 * Black viewfinder, green corner brackets, 3-step progress (Top → Underside → Stem),
 * shutter + voice note buttons. On shutter, advances to next step.
 */
import { useState } from "react";
import { X, Zap } from "lucide-react";
import { PhoneShell, StatusBar } from "../ui/PhoneShell";
import { FloatingMic } from "../ui/FloatingMic";
import { Viewfinder, StepTabs } from "../ui/Viewfinder";
import { cn } from "../../lib/utils";

type CaptureStep = 1 | 2 | 3;

interface CheckCropScreenProps {
  onClose?: () => void;
  onCaptureComplete?: (images: string[]) => void;
}

export function CheckCropScreen({
  onClose,
  onCaptureComplete,
}: CheckCropScreenProps) {
  const [step, setStep] = useState<CaptureStep>(1);
  const [captured, setCaptured] = useState<string[]>([]);

  const handleShutter = () => {
    const next = step + 1;
    if (next <= 3) {
      setCaptured((c) => [...c, `step-${step}.jpg`]);
      setStep(next as CaptureStep);
    } else {
      onCaptureComplete?.([...captured, `step-${step}.jpg`]);
    }
  };

  return (
    <PhoneShell>
      <StatusBar dark />
      <div className="flex flex-1 flex-col bg-[#0a0a0a] px-4 pt-3.5">
        {/* Header */}
        <div className="mb-2.5 flex items-center justify-between">
          <button onClick={onClose} aria-label="Close" className="text-xl text-white">
            <X className="h-5 w-5" />
          </button>
          <span className="text-[11px] font-bold text-white">
            3-Tap Capture · పంట తనిఖీ
          </span>
          <Zap className="h-4 w-4 text-white" />
        </div>

        {/* Viewfinder */}
        <Viewfinder currentStep={step} onShutter={handleShutter} />

        {/* Step tabs */}
        <StepTabs currentStep={step} />

        {/* Helper text */}
        <div className="mt-1 text-center text-[10px] text-white/50">
          Align leaf within the green brackets. Tap shutter to capture.
        </div>
      </div>

      <FloatingMic hidden />
    </PhoneShell>
  );
}
