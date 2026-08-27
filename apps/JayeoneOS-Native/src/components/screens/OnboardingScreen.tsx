"use client";
/**
 * OnboardingScreen — First-time onboarding (cluster + crops + UPI verify)
 * Drop into: apps/JayeoneOS-Native/components/screens/OnboardingScreen.tsx
 */
import { useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { PhoneShell, StatusBar } from "../ui/PhoneShell";
import { FloatingMic } from "../ui/FloatingMic";
import { Button } from "../ui/Button";
import { cn } from "../../lib/utils";

interface OnboardingScreenProps {
  onBack?: () => void;
  onComplete?: () => void;
}

const CROP_OPTIONS = [
  { id: "tomatoes", label: "🍅 Tomatoes" },
  { id: "red_gram", label: "🌱 Red Gram" },
  { id: "chilli", label: "🌶️ Chilli" },
  { id: "turmeric", label: "🟡 Turmeric" },
];

export function OnboardingScreen({ onBack, onComplete }: OnboardingScreenProps) {
  const [selectedCrops, setSelectedCrops] = useState<string[]>(["tomatoes", "red_gram"]);
  const [upiId, setUpiId] = useState("farmer.example@upi");
  const [upiVerified, setUpiVerified] = useState(true);

  const toggleCrop = (id: string) => {
    setSelectedCrops((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  return (
    <PhoneShell>
      <StatusBar />
      <div className="px-5 pt-6">
        <div className="mb-4 flex items-center gap-2">
          <button onClick={onBack} aria-label="Back">
            <ArrowLeft className="h-5 w-5 text-ink-muted" />
          </button>
          <span className="text-[11px] font-bold text-ink-muted">Step 2 of 2</span>
        </div>

        <h2 className="mb-1 text-xl font-extrabold text-ink">
          Complete Your Farm Setup
        </h2>
        <div className="mb-5 font-telugu text-sm text-emerald">
          మీ పొలం సెటప్ పూర్తి చేయండి
        </div>

        {/* Cluster (auto-detected) */}
        <div className="mb-3">
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.5px] text-ink-muted">
            Cluster (Auto-detect)
          </label>
          <div className="flex items-center gap-2 rounded-[10px] border-2 border-emerald bg-emerald-light px-3 py-2.5">
            <span className="text-base">🟢</span>
            <span className="flex-1 text-xs font-bold text-emerald-dark">
              Anantapur Organic · Narpala
            </span>
            <span className="text-[10px] text-emerald">Auto</span>
          </div>
          <div className="mt-1 text-[9px] text-ink-muted">
            Language: తెలుగు + English (auto-set by cluster)
          </div>
        </div>

        {/* Crop selection */}
        <div className="mb-3">
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.5px] text-ink-muted">
            Your Crops (select all)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {CROP_OPTIONS.map((crop) => {
              const selected = selectedCrops.includes(crop.id);
              return (
                <button
                  key={crop.id}
                  onClick={() => toggleCrop(crop.id)}
                  className={cn(
                    "rounded-pill px-2.5 py-1.5 text-[11px] font-bold transition-colors",
                    selected
                      ? "bg-emerald text-white"
                      : "border border-border bg-white text-ink-muted"
                  )}
                >
                  {crop.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* UPI verify */}
        <div className={cn("mb-3", upiVerified && "[&_.input-row]:border-emerald [&_.input-row]:bg-emerald-light")}>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.5px] text-ink-muted">
            UPI ID for Payouts
          </label>
          <div className="input-row flex items-center gap-2 rounded-[10px] border-[1.5px] border-border bg-white px-3 py-2.5">
            <input
              type="text"
              value={upiId}
              onChange={(e) => {
                setUpiId(e.target.value);
                setUpiVerified(false);
              }}
              className="flex-1 border-none bg-transparent font-mono text-xs outline-none"
            />
            <button
              onClick={() => setUpiVerified(true)}
              className={cn(
                "rounded-lg px-2.5 py-1 text-[10px] font-bold",
                upiVerified ? "bg-emerald text-white" : "bg-emerald-light text-emerald-dark"
              )}
            >
              {upiVerified ? (
                <span className="flex items-center gap-1">
                  <Check className="h-3 w-3" /> Verified
                </span>
              ) : (
                "⚡ Verify"
              )}
            </button>
          </div>
          {upiVerified && (
            <div className="mt-1 text-[9px] text-emerald">
              ✅ Matches: Farmer Name — SBI Bank Narpala
            </div>
          )}
        </div>

        <Button variant="primary" block className="mt-4" onClick={onComplete}>
          ✅ COMPLETE SETUP
        </Button>
      </div>

      <FloatingMic onPress={() => console.log("mic pressed")} />
    </PhoneShell>
  );
}
