"use client";
/**
 * AppHeader — Bilingual header with avatar, greeting, cluster, weather.
 * Drop into: apps/JayeoneOS-Native/components/ui/AppHeader.tsx
 */
import { Bell } from "lucide-react";
import type { Farmer, Cluster, ForecastDay } from "../../lib/types";
import { cn, weatherIcon } from "../../lib/utils";

interface AppHeaderProps {
  farmer: Farmer;
  cluster: Cluster;
  forecast?: ForecastDay;
  notificationCount?: number;
  onBellPress?: () => void;
  variant?: "default" | "dark";
  /** Override the avatar emoji (default: initials) */
  avatarEmoji?: string;
  /** Hide weather strip (for non-home screens) */
  hideWeather?: boolean;
}

export function AppHeader({
  farmer,
  cluster,
  forecast,
  notificationCount = 0,
  onBellPress,
  variant = "default",
  avatarEmoji,
  hideWeather = false,
}: AppHeaderProps) {
  const initials = farmer.name
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();

  const langCode: Record<string, string> = {
    te: "తె",
    hi: "हि",
    kn: "ಕನ",
    ta: "தமி",
    mr: "म",
    gu: "ગુ",
    pa: "ਪੰ",
    bn: "ব",
  };

  return (
    <div
      className={cn(
        "app-header",
        variant === "dark" && "bg-[#0a0a0a] text-white border-b-[#1f2937]"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald text-xs font-bold text-white">
          {avatarEmoji ?? initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="bilingual-telugu">నమస్కారం, {farmer.name.split(" ")[0]}</div>
          <div className="bilingual-eng">Namaskaram, {farmer.name}</div>
        </div>
        <div className="rounded-lg border border-border bg-cream-200 px-2 py-1 text-[10px] font-bold">
          {langCode[farmer.languagePref]} + EN
        </div>
        <button
          onClick={onBellPress}
          aria-label="Notifications"
          className="relative flex h-8 w-8 items-center justify-center rounded-full bg-cream-200"
        >
          <Bell className="h-4 w-4" />
          {notificationCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-alert-red text-[9px] font-bold text-white">
              {notificationCount}
            </span>
          )}
        </button>
      </div>
      {!hideWeather && forecast && (
        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-ink-muted">
          <span className="flex items-center gap-1 font-bold text-emerald">
            🟢 {cluster.name}
          </span>
          <span>·</span>
          <span className="font-bold text-ink">
            {weatherIcon(forecast.icon)} {forecast.tempC}°C
          </span>
          <span>·</span>
          <span>RH {forecast.humidityPct}%</span>
        </div>
      )}
    </div>
  );
}
