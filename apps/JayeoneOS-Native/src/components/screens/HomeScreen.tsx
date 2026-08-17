"use client";
/**
 * HomeScreen — Daily Operations Home (Tab: 🏠)
 * Drop into: apps/JayeoneOS-Native/components/screens/HomeScreen.tsx
 *
 * Layout:
 *   - AppHeader (bilingual greeting, cluster, weather, notifications)
 *   - Weather precaution banner (Rain Alert)
 *   - Hero CTA card (Check Crop Health)
 *   - Live Mandi strip (horizontal scroll, delta badge)
 *   - Day toggle (Harvest / Prep) — drives Forbidden Day Lock
 *   - Today's checklist (with done/locked states)
 *   - My Plots (chips with stage + grade badge)
 *   - Quick tools (Spray Safety, Organic Handbook)
 *   - BottomNav + FloatingMic
 */
import { useState } from "react";
import { Plus, BookOpen, FlaskConical, ChevronRight, WifiOff, Activity } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useConnectionQuality } from "../../hooks/useConnectionQuality";
import { PhoneShell, StatusBar, PhoneBody } from "../ui/PhoneShell";
import { AppHeader } from "../ui/AppHeader";
import { BottomNav } from "../ui/BottomNav";
import { FloatingMic } from "../ui/FloatingMic";
import { Card, CardHero, CardBanner } from "../ui/Card";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Badge";
import type {
  Farmer,
  Cluster,
  ForecastDay,
  MandiRate,
  Plot,
  DayMode,
  TabKey,
} from "../../lib/types";
import { cn, cropEmoji, formatINR } from "../../lib/utils";

interface HomeScreenProps {
  farmer: Farmer;
  cluster: Cluster;
  forecast: ForecastDay;
  mandiRates: MandiRate[];
  plots: Plot[];
  notificationCount?: number;
  onNavigate: (tab: TabKey) => void;
  onMarkReady?: (plotId: string) => void;
  onGoLive?: (plotId: string) => void;
}

export function HomeScreen({
  farmer,
  cluster,
  forecast,
  mandiRates,
  plots,
  notificationCount = 2,
  onNavigate,
  onMarkReady,
  onGoLive,
}: HomeScreenProps) {
  const { t } = useTranslation();
  const { quality, isLowBandwidth } = useConnectionQuality();
  const [dayMode, setDayMode] = useState<DayMode>("harvest");

  const checklist = [
    {
      label: "Cut Yerra Ponnaganti (45 bunches)",
      meta: "8:00 AM",
      done: true,
      locked: false,
    },
    {
      label: "Mark Tomato batch packed",
      meta: "by 4 PM",
      done: false,
      locked: dayMode === "prep", // Forbidden Day Lock
    },
    {
      label: "Sow Sirraku (Block C, 2 beds)",
      meta: "5:00 PM",
      done: false,
      locked: false,
    },
  ];

  return (
    <PhoneShell>
      <StatusBar />
      <AppHeader
        farmer={farmer}
        cluster={cluster}
        forecast={forecast}
        notificationCount={notificationCount}
        onBellPress={() => onNavigate("profile")}
      />
      <PhoneBody>
        {/* Network Quality Banner (2G Low Bandwidth / Offline) */}
        {quality === 'offline' && (
          <div role="status" aria-live="assertive" className="mb-2 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-bold text-amber-400">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{t('common.offline', 'Offline Mode — Changes will sync when connected')}</span>
          </div>
        )}
        {quality === '2g' && isLowBandwidth && (
          <div role="status" aria-live="polite" className="mb-2 flex items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-[11px] font-bold text-blue-400">
            <Activity className="h-4 w-4 shrink-0" />
            <span>2G Edge Mode — Low Bandwidth Optimized</span>
          </div>
        )}

        {/* Rain Alert banner */}
        <CardBanner icon="🌧️" title="Rain Alert · 36 hrs">
          Delay spraying Neem Oil until Friday morning.
        </CardBanner>

        {/* Hero CTA */}
        <CardHero
          label="Hero Action"
          title="CHECK CROP HEALTH"
          titleTelugu="పంట ఆరోగ్యం తనిఖీ చేయండి"
          cta={
            <Button variant="gold" onClick={() => onNavigate("camera")}>
              📸 Snap leaf for 3-tap diagnosis
            </Button>
          }
        />

        {/* Live Mandi strip */}
        <div className="mb-1.5 mt-2 text-[9px] font-bold uppercase tracking-[1px] text-ink-muted">
          Live Mandi · మండి ధరలు
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto py-1">
          {mandiRates.map((rate) => (
            <div
              key={rate.id}
              className="min-w-[110px] flex-shrink-0 rounded-chip border border-border bg-white p-2"
            >
              <div className="text-lg">{cropEmoji(rate.crop)}</div>
              <div className="my-0.5 text-[10px] font-bold text-ink">{rate.crop}</div>
              <div className="font-mono text-sm font-extrabold text-emerald">
                {formatINR(rate.pricePerKg)}/kg
              </div>
              <div
                className={cn(
                  "mt-0.5 text-[9px] font-bold",
                  rate.deltaVsMandi > 0 && "text-emerald",
                  rate.deltaVsMandi < 0 && "text-alert-red",
                  rate.deltaVsMandi === 0 && "text-ink-muted"
                )}
              >
                {rate.deltaVsMandi > 0 && `▲ +₹${rate.deltaVsMandi} vs Mandi`}
                {rate.deltaVsMandi < 0 && `▼ -₹${Math.abs(rate.deltaVsMandi)} vs Mandi`}
                {rate.deltaVsMandi === 0 && "— stable"}
              </div>
            </div>
          ))}
        </div>

        {/* Action buttons */}
        <div className="my-2.5 flex gap-1.5">
          <Button variant="primary" size="sm" className="flex-1" onClick={() => onMarkReady?.(plots[0]?.id)}>
            🚀 Mark Ready
          </Button>
          <Button variant="danger" size="sm" className="flex-1" onClick={() => onGoLive?.(plots[0]?.id)}>
            🔴 Go Live
          </Button>
        </div>

        {/* Day toggle (drives Forbidden Day Lock) */}
        <div className="mb-3 flex rounded-[10px] bg-cream-200 p-0.5">
          <button
            onClick={() => setDayMode("harvest")}
            className={cn(
              "flex-1 rounded-lg px-2 py-2 text-[11px] font-bold",
              dayMode === "harvest" ? "bg-white text-emerald shadow-card" : "text-ink-muted"
            )}
          >
            🌾 {t('harvest.harvest_day', 'Harvest Day')}
          </button>
          <button
            onClick={() => setDayMode("prep")}
            className={cn(
              "flex-1 rounded-lg px-2 py-2 text-[11px] font-bold",
              dayMode === "prep" ? "bg-white text-emerald shadow-card" : "text-ink-muted"
            )}
          >
            🧪 {t('harvest.prep_day', 'Prep Day')}
          </button>
        </div>

        {/* Today's checklist */}
        <Card>
          <div className="mb-1.5 text-[10px] font-extrabold text-ink">Today&apos;s Checklist</div>
          <ul className="list-none">
            {checklist.map((item, i) => (
              <li
                key={i}
                className="flex items-center gap-2 border-b border-border py-2 text-[11px] last:border-b-0"
              >
                <span
                  className={cn(
                    "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 text-[10px]",
                    item.done && "border-emerald bg-emerald text-white",
                    item.locked && "border-ink-subtle bg-ink-subtle text-white",
                    !item.done && !item.locked && "border-border-strong"
                  )}
                >
                  {item.done && "✓"}
                  {item.locked && "🔒"}
                </span>
                <span
                  className={cn(
                    "flex-1",
                    item.done && "text-ink-muted line-through",
                    item.locked && "text-ink-subtle"
                  )}
                >
                  {item.label}
                  {item.locked && (
                    <span className="ml-1 text-[9px] font-bold text-alert-red">
                      ⛔ Harvest locked — next: Wed 6:00 AM
                    </span>
                  )}
                </span>
                <span className="text-[9px] text-ink-muted">{item.meta}</span>
              </li>
            ))}
          </ul>
        </Card>

        {/* My Plots */}
        <Card>
          <div className="mb-1.5 text-[10px] font-extrabold text-ink">My Plots</div>
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto py-1">
            {plots.map((plot) => (
              <div
                key={plot.id}
                className="min-w-[110px] flex-shrink-0 rounded-chip border border-border bg-white p-2"
              >
                <div className="text-[10px] text-ink-muted">
                  Plot · {plot.crop}
                </div>
                <div className="my-0.5 text-[11px] font-bold text-ink">
                  Day {Math.floor((1783814400000 - new Date(plot.sowingDate).getTime()) / 86400000)}
                </div>
                {plot.grade && <Badge variant="emerald">Grade {plot.grade}</Badge>}
                {!plot.grade && plot.dayMode === "prep" && (
                  <Badge variant="amber">Neem recovery</Badge>
                )}
              </div>
            ))}
          </div>
        </Card>

        {/* Quick tools */}
        <div className="grid grid-cols-2 gap-2">
          <Card tight className="mb-0 flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-emerald" />
            <div>
              <div className="text-[11px] font-bold text-ink">Spray Safety</div>
              <div className="text-[9px] text-ink-muted">Mix checker</div>
            </div>
          </Card>
          <Card tight className="mb-0 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-emerald" />
            <div>
              <div className="text-[11px] font-bold text-ink">Organic Handbook</div>
              <div className="text-[9px] text-ink-muted">Offline</div>
            </div>
          </Card>
        </div>
      </PhoneBody>

      <FloatingMic onPress={() => console.log("mic pressed")} />
      <BottomNav active="home" onChange={onNavigate} />
    </PhoneShell>
  );
}
