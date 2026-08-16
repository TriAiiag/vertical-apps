"use client";
/**
 * FarmToolsScreen — Tools launchpad + Offline Queue status (Modal)
 * Drop into: apps/JayeoneOS-Native/components/screens/FarmToolsScreen.tsx
 */
import { ArrowLeft, MoreHorizontal, FlaskConical, BookOpen, Radio, Book, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PhoneShell, StatusBar, PhoneBody } from "../ui/PhoneShell";
import { FloatingMic } from "../ui/FloatingMic";
import { Card } from "../ui/Card";
import type { OfflineEvent } from "../../lib/types";
import { cn } from "../../lib/utils";

interface FarmToolsScreenProps {
  offlineQueue: OfflineEvent[];
  lastSyncAt?: string;
  onBack?: () => void;
  onSyncNow?: () => void;
  onOpenTool?: (tool: string) => void;
}

const TOOLS = [
  { id: "khatabook", icon: "🌾", nameKey: "tools.khatabook", defaultName: "Khatabook P&L", comingSoon: false },
  { id: "payment", icon: "💳", nameKey: "tools.payment", defaultName: "Payment Setup", comingSoon: false },
  { id: "golive", icon: "🔴", nameKey: "tools.golive", defaultName: "Go Live", comingSoon: false },
  { id: "profile", icon: "👤", nameKey: "tools.profile", defaultName: "Profile & Medals", comingSoon: false },
  { id: "farm_shed", icon: "🧰", nameKey: "tools.farm_shed", defaultName: "Farm Shed", comingSoon: true },
  { id: "ask_ai", icon: "🤖", nameKey: "tools.ask_ai", defaultName: "Ask AI", comingSoon: true },
];

export function FarmToolsScreen({
  offlineQueue,
  lastSyncAt = "2:45 PM",
  onBack,
  onSyncNow,
  onOpenTool,
}: FarmToolsScreenProps) {
  const { t } = useTranslation();
  return (
    <PhoneShell>
      <StatusBar />
      <div className="px-4 pt-3.5">
        <div className="flex items-center justify-between">
          <button onClick={onBack} aria-label={t('common.back', 'Back')}>
            <ArrowLeft className="h-5 w-5 text-ink" />
          </button>
          <span className="text-[11px] font-bold text-ink">🧰 {t('nav.tools', 'Farm Tools')}</span>
          <MoreHorizontal className="h-4 w-4 text-ink-muted" />
        </div>
      </div>

      <PhoneBody className="pt-0">
        {/* Tools grid */}
        <div className="mb-2.5 grid grid-cols-3 gap-2">
          {TOOLS.map((tool) => (
            <button
              key={tool.id}
              onClick={() => !tool.comingSoon && onOpenTool?.(tool.id)}
              disabled={tool.comingSoon}
              className={cn(
                "rounded-card border border-border bg-white p-3 text-center transition-transform active:scale-[0.97]",
                tool.comingSoon && "opacity-50"
              )}
            >
              <span className="mb-1 block text-2xl">{tool.icon}</span>
              <span className="text-[9px] font-bold leading-[1.2] text-ink">
                {t(tool.nameKey, tool.defaultName)}
                {tool.comingSoon && (
                  <span className="text-[8px] text-ink-muted"> ({t('common.soon', 'soon')})</span>
                )}
              </span>
            </button>
          ))}
        </div>

        {/* Offline queue status */}
        <div className="mb-2.5 rounded-card bg-[#1f2937] p-3 font-mono text-[10px] text-[#d1d5db]">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-bold text-amber">📴 {t('common.offline_queue', 'OFFLINE QUEUE')}</span>
            <span className="text-amber">{offlineQueue.length} PENDING</span>
          </div>
          {offlineQueue.map((evt) => (
            <div
              key={evt.id}
              className="flex justify-between border-b border-dashed border-[#374151] py-1 last:border-b-0"
            >
              <span className="text-[#d1d5db]">
                {evt.eventType === "LOG_YIELD" && "📦 LOG_YIELD"}
                {evt.eventType === "CAPTURE" && "📷 CAPTURE"}
                {evt.eventType === "SOW" && "🌱 SOW"}
                {evt.eventType === "MARK_PACKED" && "✅ MARK_PACKED"}
                {evt.eventType === "TREATMENT_LOG" && "💊 TREATMENT_LOG"}
              </span>
              <span className="text-[#6b7280]">
                {Object.values(evt.payload).slice(0, 2).join(" · ")}
              </span>
            </div>
          ))}
          <div className="mt-2 text-[9px] text-[#6b7280]">
            ✅ Last Sync: {lastSyncAt} · Conflicts: None
          </div>
          <button
            onClick={onSyncNow}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-button bg-emerald py-2 font-sans text-[11px] font-bold text-white shadow-button transition-transform active:scale-[0.98]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('common.sync_now', 'Sync Now · వెంటనే సింక్ చేయండి')}
          </button>
        </div>

        {/* Quick tools */}
        <Card>
          <div className="mb-2 text-[10px] font-extrabold text-ink">🔖 Quick Tools</div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-2 rounded-chip border border-border bg-white p-2.5">
              <FlaskConical className="h-5 w-5 text-emerald" />
              <div className="text-[11px] font-bold text-ink">Spray Safety</div>
            </div>
            <div className="flex items-center gap-2 rounded-chip border border-border bg-white p-2.5">
              <BookOpen className="h-5 w-5 text-emerald" />
              <div className="text-[11px] font-bold text-ink">Organic Handbook</div>
            </div>
          </div>
        </Card>
      </PhoneBody>

      <FloatingMic onPress={() => console.log("mic pressed")} />
    </PhoneShell>
  );
}
