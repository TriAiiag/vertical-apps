import { useState } from "react";
import { CameraMetadata } from "@/components/admin/video-camera";
import { CompanionState, FarmerContext, CompanionAction } from "../_utils/farm-companion.utils";

interface UseDiagnosticProps {
  farmer: FarmerContext | null;
  setState: (state: CompanionState) => void;
  addMessage: (role: "farmer" | "companion", text: string, action?: CompanionAction) => void;
  speakText: (text: string) => void;
}

export function useDiagnosticAnalysis({ farmer, setState, addMessage, speakText }: UseDiagnosticProps) {
  const [showCamera, setShowCamera] = useState(false);
  const [cameraMode, setCameraMode] = useState<"scan" | "video-quick" | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [diagnosticStep, setDiagnosticStep] = useState<"scanning" | "checking" | "finalizing" | "idle">("idle");

  const handleCameraComplete = async (blob: Blob, metadata: CameraMetadata) => {
    setShowCamera(false);
    setCameraMode(null);
    setIsAnalyzing(true);
    setState("thinking");
    setDiagnosticStep("scanning");

    let stepTimer: NodeJS.Timeout | undefined;

    try {
      const payload = {
        images: metadata.capturedImages || [],
        lat: metadata.lat,
        lng: metadata.lng,
        crop_name: farmer?.todaysCrops[0] || "Unknown",
        farmer_profile: {
          farmer_id: farmer?.id,
          market: "IN_smallholder",
          language: "te",
        },
      };

      stepTimer = setInterval(() => {
        setDiagnosticStep((prev) => {
          if (prev === "scanning") return "checking";
          if (prev === "checking") return "finalizing";
          return prev;
        });
      }, 3000);

      const res = await fetch("/api/arbiter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await res.json();

      setDiagnosticStep("idle");
      setIsAnalyzing(false);
      setState("speaking");

      const responseText = result.farmer_message || result.final_diagnosis;
      addMessage("companion", responseText, { type: "disease_detected", data: result });
      speakText(responseText);
    } catch (err) {
      console.error("Diagnostic failure", err);
      setIsAnalyzing(false);
      const errorText = "క్షమించండి, సర్వర్ సమస్య వచ్చింది. దయచేసి మళ్ళీ ప్రయత్నించండి.";
      addMessage("companion", errorText);
      speakText(errorText);
    } finally {
      if (stepTimer) clearInterval(stepTimer);
    }
  };

  return {
    showCamera, setShowCamera,
    cameraMode, setCameraMode,
    isAnalyzing, diagnosticStep,
    handleCameraComplete,
  };
}
