"use client";

// ═══════════════════════════════════════════════════════════════════
// JAYEONE OS — SOCIAL SIGNAL KNOWLEDGE COLLECTOR
//
// Collects farming remedies from the internet using social proof
// as pre-verification. No waiting for field outcomes.
//
// Signal sources:
// - YouTube: views, likes, comment sentiment, cross-video convergence
// - Comments: "tried this, worked" language in any language
// - Cross-platform: same remedy in multiple independent sources
//
// This feeds INTO the 5-layer pipeline as a pre-scored entry.
// Social proof replaces Layer 4 (field verification) temporarily
// until real farmer outcomes accumulate in the network.
// ═══════════════════════════════════════════════════════════════════

import { Globe } from "lucide-react";
import { useSocialCollection } from "./_hooks/useSocialCollection";
import { SearchForm } from "./_components/SearchForm";
import { ProgressPanel } from "./_components/ProgressPanel";
import { ResultsPanel } from "./_components/ResultsPanel";
import type { PreVerifiedRemedy } from "./_utils/social-collector.utils";

// ── MAIN COMPONENT ─────────────────────────────────────────────────

export function SocialKnowledgeCollector({
  onRemedyFound,
}: {
  onRemedyFound?: (remedy: PreVerifiedRemedy) => void;
}) {
  const {
    crop, setCrop,
    problem, setProblem,
    stage, progress, result, signals,
    runCollection, reset,
  } = useSocialCollection(onRemedyFound);

  return (
    <div className="bg-neutral-900 border border-white/[0.06] rounded-3xl overflow-hidden max-w-lg mx-auto">

      {/* Header */}
      <div className="px-5 pt-5 pb-4 border-b border-white/[0.04] bg-gradient-to-r from-red-500/5 to-transparent">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-2xl bg-red-500/15 border border-red-500/20 flex items-center justify-center">
            <Globe size={18} className="text-red-400" />
          </div>
          <div>
            <p className="text-white font-black text-sm">Social Knowledge Collector</p>
            <p className="text-red-400 text-[10px] font-bold uppercase tracking-widest">
              Internet proof before field trials exist
            </p>
          </div>
        </div>
        <p className="text-neutral-500 text-[11px] leading-relaxed">
          Collects remedies from YouTube, forums, farming groups worldwide. Judges by likes, views,
          comment outcomes, and how many independent sources discovered the same remedy.
        </p>
      </div>

      <div className="p-5 space-y-4">
        {stage === "idle" && (
          <SearchForm
            crop={crop} setCrop={setCrop}
            problem={problem} setProblem={setProblem}
            onSubmit={runCollection}
          />
        )}

        {(stage === "searching" || stage === "analyzing") && (
          <ProgressPanel stage={stage} progress={progress} />
        )}

        {stage === "result" && result && (
          <ResultsPanel
            result={result}
            signals={signals}
            progress={progress}
            onReset={reset}
          />
        )}
      </div>
    </div>
  );
}
