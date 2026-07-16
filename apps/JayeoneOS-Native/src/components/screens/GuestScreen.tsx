"use client";
/**
 * GuestScreen — Pre-Auth / Guest state (1-free-scan teaser)
 * Drop into: apps/JayeoneOS-Native/components/screens/GuestScreen.tsx
 */
import { useState } from "react";
import { PhoneShell, StatusBar } from "../ui/PhoneShell";
import { FloatingMic } from "../ui/FloatingMic";
import { CardBanner } from "../ui/Card";
import { Button } from "../ui/Button";
import type { MandiRate } from "../../lib/types";
import { cn, cropEmoji, formatINR } from "../../lib/utils";

interface GuestScreenProps {
  mandiRates: MandiRate[];
  onGetOtp?: (phone: string) => void;
  onFreeScan?: () => void;
}

export function GuestScreen({
  mandiRates,
  onGetOtp,
  onFreeScan,
}: GuestScreenProps) {
  const [phone, setPhone] = useState("");

  return (
    <PhoneShell>
      <StatusBar />
      <div className="px-5 pt-6">
        {/* Logo */}
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald text-3xl">
          🌿
        </div>

        {/* Title */}
        <h2 className="text-center text-xl font-extrabold text-ink">Jayeon Kisan</h2>
        <div className="mb-6 text-center font-telugu text-sm text-emerald">
          జయోన్ కిసాన్
        </div>

        {/* Free scan banner */}
        <button onClick={onFreeScan} className="block w-full text-left">
          <CardBanner icon="📸" title="FREE: 1 Crop Health Scan">
            Snap any leaf photo to test instant disease diagnosis. No login needed.
          </CardBanner>
        </button>

        {/* Read-only mandi rates */}
        <div className="mb-3.5 rounded-card border border-border bg-white p-3">
          <div className="mb-1.5 text-[9px] font-bold uppercase tracking-[1px] text-ink-muted">
            Today&apos;s Mandi Rates (Read-only)
          </div>
          <div className="flex gap-2">
            {mandiRates.map((rate) => (
              <div
                key={rate.id}
                className="min-w-[90px] flex-shrink-0 rounded-chip border border-border bg-white p-2"
              >
                <div className="text-lg">{cropEmoji(rate.crop)}</div>
                <div className="my-0.5 text-[10px] font-bold text-ink">{rate.crop}</div>
                <div className="font-mono text-sm font-extrabold text-emerald">
                  {formatINR(rate.pricePerKg)}/kg
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* OTP gate */}
        <Button variant="primary" block className="mb-2">
          📱 ENTER MOBILE TO JOIN CLUSTER
        </Button>
        <div className="mb-4 flex items-center gap-2 rounded-[12px] border-2 border-border bg-white px-3.5 py-3 focus-within:border-emerald">
          <span className="text-sm font-bold text-ink">🇮🇳 +91</span>
          <input
            type="tel"
            inputMode="numeric"
            placeholder="98••••••42"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
            className="flex-1 border-none bg-transparent font-mono text-base font-semibold outline-none"
          />
          <button
            onClick={() => onGetOtp?.(phone)}
            disabled={phone.length < 10}
            className={cn(
              "rounded-lg px-2.5 py-1 text-[10px] font-bold",
              phone.length < 10
                ? "bg-cream-200 text-ink-subtle"
                : "bg-emerald-light text-emerald-dark"
            )}
          >
            ⚡ OTP
          </button>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-ink-muted">
          🛡️ Your data stays on device until you verify
        </div>
      </div>

      <FloatingMic onPress={() => console.log("mic pressed")} />
    </PhoneShell>
  );
}
