"use client";
/**
 * RemedyScreen — Phytochemical-verified remedy panel (Modal, post-capture)
 * Drop into: apps/JayeoneOS-Native/components/screens/RemedyScreen.tsx
 *
 * Shows: diagnosis card (severity + Telugu translation) + remedy card
 * (Phyto-Verified badge + PubChem CID + science block) + action buttons
 * (Spray Safety / Save Offline / Publish Grade A) + Fermentation Alarm
 * + Log Treatment to Timeline.
 */
import { ArrowLeft, MoreHorizontal, Volume2, Clock, Calendar, Save } from "lucide-react";
import { PhoneShell, StatusBar, PhoneBody } from "../ui/PhoneShell";
import { FloatingMic } from "../ui/FloatingMic";
import { Card } from "../ui/Card";
import { Button, ButtonGroup } from "../ui/Button";
import { PhytoBadge } from "../ui/Badge";
import type { Remedy, Scan } from "../../lib/types";
import { cn } from "../../lib/utils";

interface RemedyScreenProps {
  scan: Scan;
  remedy: Remedy;
  onBack?: () => void;
  onListen?: () => void;
  onSetAlarm?: (hours: number) => void;
  onLogTreatment?: () => void;
  onSaveOffline?: () => void;
  onPublish?: () => void;
  onCheckSpraySafety?: () => void;
}

export function RemedyScreen({
  scan,
  remedy,
  onBack,
  onListen,
  onSetAlarm,
  onLogTreatment,
  onSaveOffline,
  onPublish,
  onCheckSpraySafety,
}: RemedyScreenProps) {
  const severityColor =
    scan.confidence && scan.confidence > 0.8
      ? "bg-amber-light text-amber-dark"
      : "bg-alert-redLight text-alert-red";

  return (
    <PhoneShell>
      <StatusBar />
      <div className="px-4 pt-3.5">
        <div className="flex items-center justify-between">
          <button onClick={onBack} aria-label="Back" className="text-lg text-ink">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <span className="text-[11px] font-bold text-ink">Diagnosis Result</span>
          <MoreHorizontal className="h-4 w-4 text-ink-muted" />
        </div>
      </div>

      <PhoneBody className="pt-0">
        {/* Diagnosis card */}
        <div className="mb-2.5 rounded-[10px] border border-l-4 border-l-amber bg-amber-light p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span
              className={cn(
                "rounded-pill bg-[#F5E1A4] px-2 py-0.5 text-[9px] font-extrabold uppercase",
                "text-amber-dark"
              )}
            >
              🟡 Low Severity
            </span>
            <button
              onClick={onListen}
              className="flex items-center gap-1 text-[10px] font-bold text-emerald"
            >
              <Volume2 className="h-3 w-3" /> Listen in Telugu
            </button>
          </div>
          <div className="mb-1 text-[13px] font-bold text-ink">
            {scan.diagnosis}
          </div>
          <div className="mb-2 font-telugu text-[11px] text-ink-muted">
            ఎర్లీ బ్లైట్ ఫంగస్ · Tomato · Plot 1
          </div>
          <div className="font-mono text-[9px] text-ink-muted">
            Confidence: {Math.round((scan.confidence ?? 0) * 100)}% · {scan.imageUrls.length} photos captured
          </div>
        </div>

        {/* Remedy card */}
        <Card>
          <PhytoBadge />
          <div className="mb-1 text-[12px] font-bold text-ink">
            🌿 {remedy.formulation}
          </div>
          <div className="mb-2 text-[10px] leading-[1.5] text-ink-muted">
            {remedy.activeCompound} spray · {remedy.dosage} · Spray at dusk, repeat after 7 days
          </div>
          <div className="rounded-lg bg-cream-200 p-2 font-mono text-[9px] leading-[1.5] text-ink-muted">
            <div>
              <span className="font-bold text-emerald">✓ Verified Active Compound:</span>
            </div>
            <div>
              {remedy.activeCompound} (PubChem CID: {remedy.pubchemCid})
            </div>
            <div>Safety: phytotoxic above {remedy.spraySafety.phytotoxicAbove}</div>
          </div>
        </Card>

        {/* Action row */}
        <ButtonGroup className="mb-2.5 mt-2.5 grid grid-cols-3 gap-1.5">
          <Button variant="ghost" size="sm" onClick={onCheckSpraySafety}>
            🧪 Spray Safety
          </Button>
          <Button variant="ghost" size="sm" onClick={onSaveOffline}>
            🔖 Save Offline
          </Button>
          <Button variant="ghost" size="sm" onClick={onPublish}>
            🚀 Publish
          </Button>
        </ButtonGroup>

        {/* Fermentation alarm (only if remedy requires fermentation) */}
        {remedy.fermentationHours && (
          <Card className="border-amber bg-amber-light">
            <div className="mb-1.5 flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-dark" />
              <div>
                <div className="text-[11px] font-extrabold text-amber-dark">
                  Set {remedy.fermentationHours}-Hour Alarm
                </div>
                <div className="text-[9px] text-amber-dark">
                  For fermented formulation
                </div>
              </div>
            </div>
            <Button
              variant="amber"
              size="sm"
              block
              onClick={() => onSetAlarm?.(remedy.fermentationHours!)}
            >
              ⏰ SET ALARM ({remedy.fermentationHours} HRS)
            </Button>
          </Card>
        )}

        <Button variant="primary" block className="mt-2" onClick={onLogTreatment}>
          <Save className="h-3 w-3" /> LOG TREATMENT TO TIMELINE
        </Button>
        <Button variant="ghost" block className="mt-1.5">
          <Calendar className="h-3 w-3" /> ADD TO SCHEDULE
        </Button>
      </PhoneBody>

      <FloatingMic onPress={() => console.log("mic pressed")} />
    </PhoneShell>
  );
}
