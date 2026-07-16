"use client";
/**
 * GoLiveScreen — Live Farm Broadcast Studio (Modal)
 * Drop into: apps/JayeoneOS-Native/components/screens/GoLiveScreen.tsx
 *
 * Simulcast to Jayeon Storefront + Cluster YouTube Live (VOD auto-archive).
 */
import { useState } from "react";
import { X, Settings, RefreshCw } from "lucide-react";
import { PhoneShell } from "../ui/PhoneShell";
import { Button } from "../ui/Button";
import { cn } from "../../lib/utils";

interface GoLiveScreenProps {
  broadcastTitle?: string;
  onClose?: () => void;
  onGoLive?: (destinations: { storefront: boolean; youtube: boolean }) => void;
}

export function GoLiveScreen({
  broadcastTitle = "Harvesting Certified Organic Tomatoes — Narpala Cluster",
  onClose,
  onGoLive,
}: GoLiveScreenProps) {
  const [storefront, setStorefront] = useState(true);
  const [youtube, setYoutube] = useState(true);

  return (
    <PhoneShell>
      {/* Dark status bar */}
      <div className="flex shrink-0 items-center justify-between bg-[#0a0a0a] px-6 pb-1 pt-3.5 text-[11px] font-bold text-white">
        <span>9:48</span>
        <div className="flex items-center gap-1.5 text-[10px]">
          <span>4G</span>
          <div className="relative h-[11px] w-[22px] rounded-[3px] border-[1.5px] border-white p-px">
            <span className="block h-full w-[80%] rounded-[1px] bg-emerald" />
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col bg-[#0a0a0a] px-4 pt-3.5">
        {/* Header */}
        <div className="mb-2.5 flex items-center justify-between">
          <button onClick={onClose} aria-label="Close" className="text-white">
            <X className="h-5 w-5" />
          </button>
          <span className="text-[11px] font-bold text-white">
            🔴 Live Broadcast Studio
          </span>
          <Settings className="h-4 w-4 text-white" />
        </div>

        {/* Live studio viewfinder */}
        <div className="relative mb-3 flex-1 overflow-hidden rounded-card bg-gradient-to-br from-[#1a3a1a] to-[#0a1a0a]">
          <div className="absolute inset-0 flex items-center justify-center text-[80px] opacity-30">
            🌾
          </div>

          {/* Live pill */}
          <div className="absolute left-3 top-3 flex items-center gap-1 rounded-pill bg-alert-red px-2.5 py-1 text-[10px] font-extrabold text-white">
            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-white" />
            PREVIEW
          </div>

          {/* Camera indicator */}
          <div className="absolute right-3 top-3 rounded-lg bg-black/60 px-2 py-1 text-[9px] font-bold text-white">
            📷 Back cam
          </div>

          {/* Broadcast title */}
          <div className="absolute bottom-14 left-3 right-3 text-[12px] font-bold leading-[1.3] text-white">
            {broadcastTitle}
            <div className="mt-0.5 text-[10px] opacity-70">
              Narpala Cluster · Plot 1
            </div>
          </div>

          {/* Studio controls */}
          <div className="absolute bottom-3 left-3 right-3 flex gap-2">
            <div className="flex-1 rounded-lg bg-white/15 px-2 py-2 text-center text-[10px] font-bold text-white">
              <RefreshCw className="mx-auto h-3 w-3" /> Flip
            </div>
            <button
              onClick={() => onGoLive?.({ storefront, youtube })}
              className="flex-1 rounded-lg bg-alert-red px-2 py-2 text-center text-[10px] font-bold text-white"
            >
              🔴 GO LIVE
            </button>
          </div>
        </div>

        {/* Simulcast destinations */}
        <div className="mb-3 rounded-[10px] bg-white/8 p-2.5">
          <div className="mb-1.5 text-[10px] font-bold text-white/70">
            SIMULCAST DESTINATIONS
          </div>
          <label className="mb-1.5 flex cursor-pointer items-center gap-2">
            <span
              className={cn(
                "flex h-[18px] w-[18px] items-center justify-center rounded text-[11px]",
                storefront ? "bg-emerald text-white" : "border-2 border-white/30"
              )}
              onClick={() => setStorefront(!storefront)}
            >
              {storefront && "✓"}
            </span>
            <span className="flex-1 text-[11px] text-white">Jayeon Storefront</span>
            <span className="text-[9px] text-white/50">🔴 LIVE badge to buyers</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <span
              className={cn(
                "flex h-[18px] w-[18px] items-center justify-center rounded text-[11px]",
                youtube ? "bg-emerald text-white" : "border-2 border-white/30"
              )}
              onClick={() => setYoutube(!youtube)}
            >
              {youtube && "✓"}
            </span>
            <span className="flex-1 text-[11px] text-white">Cluster YouTube Live</span>
            <span className="text-[9px] text-white/50">VOD auto-archive</span>
          </label>
        </div>

        <div className="mb-3.5 text-center text-[9px] leading-[1.4] text-white/50">
          YouTube API quota: 10,000/day remaining
          <br />
          Last broadcast: 4 days ago · 247 viewers
        </div>
      </div>
    </PhoneShell>
  );
}
