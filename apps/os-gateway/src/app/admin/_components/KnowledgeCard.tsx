"use client";

import { useState } from "react";
import {
  Leaf, Star, AlertTriangle, ChevronDown, ChevronUp, Loader2,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { castElderVote } from "../_services/knowledge-pipeline.service";
import type { KnowledgeEntry, KnowledgeStatus, LayerStatus } from "../_utils/knowledge-pipeline.utils";

// ── KNOWLEDGE ENTRY DISPLAY (for the store / farmer view) ──────────

export function KnowledgeCard({ entry }: { entry: KnowledgeEntry }) {
  const [expanded, setExpanded] = useState(false);
  const [localApproves, setLocalApproves] = useState(entry.elder_votes.approve);
  const [localFlags, setLocalFlags] = useState(entry.elder_votes.flag);
  const [localTrust, setLocalTrust] = useState(entry.trust_score);
  const [localStatus, setLocalStatus] = useState<KnowledgeStatus>(entry.status);
  const [isVoting, setIsVoting] = useState(false);
  const [voted, setVoted] = useState<"approve" | "flag" | null>(null);

  const handleVote = async (type: "approve" | "flag") => {
    if (voted || isVoting || localStatus === "rejected") return;
    setIsVoting(true);

    try {
      const { newApprove, newFlag, newScore, newStatus } = await castElderVote(
        entry.id,
        type,
        localApproves,
        localFlags,
        localTrust,
        localStatus,
      );
      setLocalApproves(newApprove);
      setLocalFlags(newFlag);
      setLocalTrust(newScore);
      setLocalStatus(newStatus);
      setVoted(type);
    } catch (err) {
      console.error("Failed to cast vote in Supabase:", err);
      console.warn("Error: Unable to save vote to server.");
    } finally {
      setIsVoting(false);
    }
  };

  const statusConfig = ({
    rejected:       { color: "red",     label: "Rejected",         icon: "❌" },
    provisional:    { color: "amber",   label: "Provisional",      icon: "⏳" },
    verified:       { color: "emerald", label: "Field Verified",   icon: "✅" },
    elder_verified: { color: "gold",    label: "Elder Verified",   icon: "⭐" },
    ingesting:      { color: "violet",  label: "Processing",       icon: "⏳" },
  } as Record<string, { color: string; label: string; icon: string }>)[localStatus]
    || { color: "neutral", label: "Unknown", icon: "❓" };

  const triedCount = entry.field_outcomes.filter(o => o.result !== "not_tried").length;
  const betterCount = entry.field_outcomes.filter(o => o.result === "better").length;

  return (
    <div className={`bg-white/[0.02] border rounded-2xl overflow-hidden transition-all ${localStatus === 'rejected' ? 'border-red-500/30 opacity-70' : 'border-white/[0.06]'}`}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-[9px] font-black px-2 py-0.5 rounded-full border bg-${statusConfig.color}-500/10 border-${statusConfig.color}-500/20 text-${statusConfig.color}-400 uppercase`}>
                {statusConfig.icon} {statusConfig.label}
              </span>
              {entry.crop && (
                <span className="text-[9px] font-bold text-neutral-600 px-2 py-0.5 bg-white/5 rounded-full">
                  {entry.crop}
                </span>
              )}
            </div>
            <p className="text-white font-black text-sm mt-2">{entry.topic}</p>
            <p className="text-neutral-400 text-xs mt-1 leading-relaxed line-clamp-2">{entry.raw_text}</p>
          </div>
          <div className="text-right shrink-0">
            <div className="relative w-12 h-12">
              <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48">
                <circle cx="24" cy="24" r="19" fill="none" stroke="white" strokeOpacity="0.05" strokeWidth="5" />
                <circle cx="24" cy="24" r="19" fill="none"
                  stroke={localTrust >= 70 ? "#10b981" : localTrust >= 40 ? "#f59e0b" : "#ef4444"}
                  strokeWidth="5" strokeLinecap="round"
                  strokeDasharray={`${(localTrust / 100) * 119} 119`}
                  className="transition-all duration-1000"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-white font-black text-xs">{localTrust}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Stats row */}
        <div className="flex items-center justify-between mt-4 border-t border-white/[0.04] pt-3">
          <div className="flex items-center gap-3">
            {triedCount > 0 && (
              <div className="flex items-center gap-1.5">
                <Leaf size={11} className="text-emerald-500" />
                <span className="text-[10px] text-neutral-500">
                  {betterCount}/{triedCount} farmers improved
                </span>
              </div>
            )}
            {localApproves > 0 && (
              <div className="flex items-center gap-1.5">
                <Star size={11} className="text-amber-500" />
                <span className="text-[10px] text-neutral-500">
                  {localApproves} elder approvals
                </span>
              </div>
            )}
            {localFlags > 0 && (
              <div className="flex items-center gap-1.5">
                <AlertTriangle size={11} className="text-red-500" />
                <span className="text-[10px] text-red-500">
                  {localFlags} flags
                </span>
              </div>
            )}
          </div>

          {/* Elder Council Actions */}
          {localStatus !== 'rejected' && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleVote('approve')}
                disabled={voted !== null || isVoting}
                className={`px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-black uppercase rounded-lg transition-all ${voted === 'approve' ? 'bg-emerald-500 text-black' : 'hover:bg-emerald-500/20 disabled:opacity-50'}`}
              >
                {isVoting && !voted ? <Loader2 size={10} className="inline animate-spin mr-1"/> : '👍 Approve'}
              </button>
              <button
                onClick={() => handleVote('flag')}
                disabled={voted !== null || isVoting}
                className={`px-3 py-1 bg-red-500/10 text-red-400 border border-red-500/20 text-[10px] font-black uppercase rounded-lg transition-all ${voted === 'flag' ? 'bg-red-500 text-black' : 'hover:bg-red-500/20 disabled:opacity-50'}`}
              >
                {isVoting && !voted ? <Loader2 size={10} className="inline animate-spin mr-1"/> : '🚩 Flag'}
              </button>
            </div>
          )}
        </div>

        {/* Expand toggle */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-1 text-neutral-600 text-[10px] font-bold mt-3 hover:text-neutral-400 transition-colors"
        >
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          {expanded ? "Less" : "See layer results"}
        </button>
      </div>

      {/* Expanded layers */}
      {expanded && (
        <div className="px-4 pb-4 space-y-2 border-t border-white/[0.04] pt-3 bg-white/[0.01]">
          {entry.layers.map(l => (
            <div key={l.layer} className="flex items-start gap-2">
              <span className={`text-[9px] font-black shrink-0 mt-0.5 ${
                l.status === "pass" ? "text-emerald-500" :
                l.status === "fail" ? "text-red-500" : "text-neutral-600"
              }`}>
                L{l.layer}
              </span>
              <p className="text-[10px] text-neutral-600 leading-relaxed">{l.reasoning}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
