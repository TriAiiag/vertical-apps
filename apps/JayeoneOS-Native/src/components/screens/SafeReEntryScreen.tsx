"use client";
/**
 * SafeReEntryScreen — Logged-out / session-expired state
 * Drop into: apps/JayeoneOS-Native/components/screens/SafeReEntryScreen.tsx
 *
 * Trust preservation: promises locally-saved data + 1-tap OTP resume.
 */
import { PhoneShell, StatusBar } from "../ui/PhoneShell";
import { FloatingMic } from "../ui/FloatingMic";
import { Button } from "../ui/Button";
import type { Farmer } from "../../lib/types";
import { maskPhone } from "../../lib/utils";

interface SafeReEntryScreenProps {
  farmer: Farmer;
  pendingScansCount?: number;
  pendingYieldLogsCount?: number;
  onQuickLogin?: () => void;
  onSwitchNumber?: () => void;
}

export function SafeReEntryScreen({
  farmer,
  pendingScansCount = 2,
  pendingYieldLogsCount = 1,
  onQuickLogin,
  onSwitchNumber,
}: SafeReEntryScreenProps) {
  return (
    <PhoneShell>
      <StatusBar />
      <div className="px-6 pt-12 text-center">
        {/* Lock icon */}
        <div className="mb-4 text-6xl">🔒</div>
        <h2 className="mb-1.5 text-xl font-extrabold text-ink">Session Expired</h2>
        <div className="mb-6 font-telugu text-sm text-emerald">
          సెషన్ గడువు ముగిసింది
        </div>

        {/* Last login card */}
        <div className="mb-5 rounded-card bg-cream-200 p-3.5 text-left">
          <div className="mb-1.5 text-[10px] text-ink-muted">Last login</div>
          <div className="mb-0.5 text-sm font-bold text-ink">{farmer.name}</div>
          <div className="font-mono text-[11px] text-ink-muted">
            +91 {maskPhone(farmer.phone)}
          </div>
          <div className="mt-1 text-[10px] text-emerald">🟢 Anantapur Cluster</div>
        </div>

        {/* Data-safe card */}
        <div className="mb-6 rounded-card border border-emerald bg-emerald-light p-3.5 text-left">
          <div className="mb-2 text-[10px] font-extrabold text-emerald-dark">
            📦 GOOD NEWS: YOUR DATA IS SAFE
          </div>
          <div className="space-y-1 text-[11px] text-emerald-dark">
            <div>📷 {pendingScansCount} unpublished crop scans saved</div>
            <div>🌱 {pendingYieldLogsCount} yield log queued</div>
            <div>✅ Will sync on re-login</div>
          </div>
        </div>

        <Button variant="primary" block className="mb-2" onClick={onQuickLogin}>
          ⚡ QUICK LOG IN VIA OTP
        </Button>
        <Button variant="ghost" block onClick={onSwitchNumber}>
          Switch to a different number
        </Button>
      </div>

      <FloatingMic onPress={() => console.log("mic pressed")} />
    </PhoneShell>
  );
}
