"use client";
/**
 * MausamScreen — Hyper-Local Weather + AI Fungal-Risk Advisory (Tab: ⛅)
 * Drop into: apps/JayeoneOS-Native/components/screens/MausamScreen.tsx
 */
import { Volume2, Calendar } from "lucide-react";
import { PhoneShell, StatusBar, PhoneBody } from "../ui/PhoneShell";
import { AppHeader } from "../ui/AppHeader";
import { BottomNav } from "../ui/BottomNav";
import { FloatingMic } from "../ui/FloatingMic";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import type {
  Farmer,
  Cluster,
  ForecastDay,
  FungalRiskAdvisory,
  TabKey,
} from "../../lib/types";
import { cn, weatherIcon } from "../../lib/utils";

interface MausamScreenProps {
  farmer: Farmer;
  cluster: Cluster;
  forecast: ForecastDay[];
  riskAdvisory?: FungalRiskAdvisory;
  onNavigate: (tab: TabKey) => void;
  onListen?: () => void;
  onViewRecipe?: (remedyId: string) => void;
}

export function MausamScreen({
  farmer,
  cluster,
  forecast,
  riskAdvisory,
  onNavigate,
  onListen,
  onViewRecipe,
}: MausamScreenProps) {
  return (
    <PhoneShell>
      <StatusBar />
      <AppHeader
        farmer={farmer}
        cluster={cluster}
        avatarEmoji="⛅"
        hideWeather
      />
      <PhoneBody>
        <div className="mb-1.5 mt-1 text-[9px] font-bold uppercase tracking-[1px] text-ink-muted">
          5-Day Cluster Forecast · {cluster.name}
        </div>

        {/* Forecast strip */}
        <div className="mb-2.5 grid grid-cols-5 gap-1">
          {forecast.map((day, i) => (
            <div
              key={day.date}
              className={cn(
                "rounded-lg border p-1.5 text-center",
                i === 0 && "border-emerald bg-emerald-light",
                i !== 0 && day.isRiskDay && "border-alert-red bg-alert-redLight",
                i !== 0 && !day.isRiskDay && "border-border bg-white"
              )}
            >
              <div className="text-[8px] font-bold uppercase text-ink-muted">
                {day.dayLabel}
              </div>
              <div className="my-0.5 text-lg">{weatherIcon(day.icon)}</div>
              <div className="text-[11px] font-extrabold text-ink">{day.tempC}°</div>
              <div className="text-[8px] text-ink-muted">RH {day.humidityPct}%</div>
            </div>
          ))}
        </div>

        {/* Fungal Risk Advisory */}
        {riskAdvisory && (
          <div className="mb-2.5 rounded-[12px] border border-l-4 border-l-alert-red border-[#F5B7B1] bg-alert-redLight p-3">
            <div className="mb-1.5 flex items-center justify-between">
              <div className="text-[9px] font-extrabold uppercase text-alert-red">
                ⚠ High Fungal Risk ·{" "}
                {new Date(riskAdvisory.triggerDate).toLocaleDateString("en-IN", {
                  weekday: "long",
                })}
              </div>
              <span className="rounded-md bg-white px-1.5 py-0.5 text-[9px] font-bold text-alert-red">
                Risk {riskAdvisory.riskScore}/100
              </span>
            </div>
            <div className="mb-1 text-[11px] text-[#7B241C]">
              <b>Crop:</b> {riskAdvisory.crop}
            </div>
            <div className="mb-1 text-[11px] text-[#7B241C]">
              <b>Why:</b> {riskAdvisory.reason}
            </div>
            <div className="mb-2 text-[11px] text-[#7B241C]">
              <b>Action:</b> {riskAdvisory.recommendedAction}
            </div>
            <div className="flex gap-1.5">
              <Button variant="primary" size="sm" className="flex-1" onClick={onListen}>
                <Volume2 className="h-3 w-3" /> Listen (Telugu)
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="flex-1 bg-white"
                onClick={() => onViewRecipe?.(riskAdvisory.remedyId)}
              >
                🧪 View Recipe
              </Button>
            </div>
          </div>
        )}

        {/* 7-Day Precaution Calendar */}
        <Card>
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold text-ink">
            <Calendar className="h-3 w-3" /> 7-Day Precaution Calendar
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => {
              const tone =
                i === 3
                  ? "bg-alert-red text-white"
                  : i === 2
                  ? "bg-alert-redLight"
                  : i === 1 || i === 4
                  ? "bg-amber-light"
                  : "bg-emerald-light";
              const icon = i === 3 ? "🦠" : i === 2 ? "🚨" : i === 1 || i === 4 ? "⚠" : "✓";
              return (
                <div
                  key={i}
                  className={cn("rounded p-1.5 text-center text-[8px]", tone)}
                >
                  {d}
                  <br />
                  {icon}
                </div>
              );
            })}
          </div>
        </Card>
      </PhoneBody>

      <FloatingMic onPress={() => console.log("mic pressed")} />
      <BottomNav active="mausam" onChange={onNavigate} />
    </PhoneShell>
  );
}
