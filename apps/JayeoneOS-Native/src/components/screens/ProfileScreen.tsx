"use client";
/**
 * ProfileScreen — Grower Showcase + Privacy Toggle + Medals (Tab: 👤)
 * Drop into: apps/JayeoneOS-Native/components/screens/ProfileScreen.tsx
 */
import { Settings, Share2, Radio, LogOut } from "lucide-react";
import { useState } from "react";
import { PhoneShell, StatusBar, PhoneBody } from "../ui/PhoneShell";
import { AppHeader } from "../ui/AppHeader";
import { BottomNav } from "../ui/BottomNav";
import { FloatingMic } from "../ui/FloatingMic";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import type { Cluster, Farmer, PrivacyMode, TabKey } from "../../lib/types";
import { cn } from "../../lib/utils";

interface ProfileScreenProps {
  farmer: Farmer;
  cluster: Cluster;
  onNavigate: (tab: TabKey) => void;
  onGoLive?: () => void;
  onShareWhatsApp?: () => void;
  onLogout?: () => void;
}

export function ProfileScreen({
  farmer,
  cluster,
  onNavigate,
  onGoLive,
  onShareWhatsApp,
  onLogout,
}: ProfileScreenProps) {
  const [privacy, setPrivacy] = useState<PrivacyMode>(farmer.privacyMode);

  const initials = farmer.name
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();

  const medalTone: Record<string, string> = {
    gold: "bg-gradient-to-br from-[#FFD700] to-[#DAA520]",
    silver: "bg-gradient-to-br from-[#E8E8E8] to-[#B8B8B8]",
    bronze: "bg-gradient-to-br from-[#F5E1A4] to-[#E5A100]",
  };

  return (
    <PhoneShell>
      <StatusBar />
      <AppHeader farmer={farmer} cluster={cluster} hideWeather />
      <PhoneBody>
        {/* Privacy toggle */}
        <div className="mb-3 flex rounded-[10px] bg-cream-200 p-0.5">
          <button
            onClick={() => setPrivacy("anonymized")}
            className={cn(
              "flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-[10px] font-bold",
              privacy === "anonymized" ? "bg-emerald text-white" : "text-ink-muted"
            )}
          >
            🛡️ Anonymized
          </button>
          <button
            onClick={() => setPrivacy("public")}
            className={cn(
              "flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-[10px] font-bold",
              privacy === "public" ? "bg-emerald text-white" : "text-ink-muted"
            )}
          >
            🌟 Public Showcase
          </button>
        </div>

        {/* Farmer identity card */}
        <Card className="bg-gradient-to-br from-cream-200 to-emerald-light text-center">
          <div className="mx-auto mb-2 flex h-[60px] w-[60px] items-center justify-center rounded-full bg-emerald text-xl font-extrabold text-white">
            {initials}
          </div>
          <div className="text-sm font-extrabold text-ink">
            Master Farmer {farmer.name}
          </div>
          <div className="text-[10px] text-ink-muted">{cluster.name}</div>
          <div className="mt-2 inline-flex items-center gap-1 rounded-pill bg-emerald px-2.5 py-1 text-[9px] font-bold text-white">
            🌿 {farmer.verifiedSeasonsCount} Seasons · 100% Zero Chemical Residue
          </div>
        </Card>

        {/* Medals */}
        <div className="mb-1.5 mt-3 text-[9px] font-bold uppercase tracking-[1px] text-ink-muted">
          Kaggle-style Achievements
        </div>
        <div className="flex flex-wrap gap-2">
          {farmer.medals.map((medal) => (
            <div
              key={medal.id}
              className={cn(
                "flex-1 rounded-[10px] p-2.5 text-center shadow-card",
                medalTone[medal.tier]
              )}
            >
              <div className="mb-1 text-2xl">{medal.icon}</div>
              <div
                className={cn(
                  "text-[9px] font-extrabold leading-[1.2]",
                  medal.tier === "gold" && "text-[#4a3500]",
                  medal.tier === "silver" && "text-[#4a4a4a]",
                  medal.tier === "bronze" && "text-[#6B5510]"
                )}
              >
                {medal.name}
              </div>
            </div>
          ))}
        </div>

        {/* Verified payout card */}
        <Card className="mt-3">
          <div className="mb-1.5 text-[10px] font-extrabold text-ink">
            💳 Verified Payout
          </div>
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] text-ink">{farmer.upiId}</span>
            <span className="text-[9px] font-bold text-emerald">✓ Verified</span>
          </div>
        </Card>

        {/* Actions */}
        <Button variant="ghost" block className="mt-2" onClick={onShareWhatsApp}>
          <Share2 className="h-3 w-3" /> Share Profile on WhatsApp
        </Button>
        <Button variant="danger" block className="mt-1.5" onClick={onGoLive}>
          <Radio className="h-3 w-3" /> GO LIVE FROM FIELD
        </Button>
        <Button
          variant="ghost"
          block
          className="mt-1.5 !text-alert-red"
          onClick={onLogout}
        >
          <LogOut className="h-3 w-3" /> Log Out (Test Re-entry)
        </Button>
      </PhoneBody>

      <FloatingMic onPress={() => console.log("mic pressed")} />
      <BottomNav active="profile" onChange={onNavigate} />
    </PhoneShell>
  );
}
