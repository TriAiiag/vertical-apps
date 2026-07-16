import { CheckCircle, AlertTriangle, Layers } from "lucide-react";
import type { PreVerifiedRemedy, SocialSignal } from "../_utils/social-collector.utils";

interface ResultsPanelProps {
  result: PreVerifiedRemedy;
  signals: SocialSignal[];
  progress: string[];
  onReset: () => void;
}

export function ResultsPanel({ result, signals, progress, onReset }: ResultsPanelProps) {
  return (
    <div className="space-y-4">
      {progress.map((p, i) => (
        <div key={i} className="flex items-start gap-2">
          <CheckCircle size={11} className="text-emerald-500 mt-0.5 shrink-0" />
          <p className="text-neutral-400 text-[11px]">{p}</p>
        </div>
      ))}

      {/* Score summary */}
      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06]">
        {[
          { label: "Social Trust", value: result.social_trust_score, color: result.social_trust_score >= 70 ? "emerald" : "amber" },
          { label: "Convergence", value: result.convergence_score, color: result.convergence_score >= 70 ? "emerald" : "amber" },
          { label: "Positive Rate", value: Math.round(result.positive_outcome_rate * 100), color: result.positive_outcome_rate >= 0.7 ? "emerald" : "amber" },
        ].map(({ label, value, color }) => (
          <div key={label} className="text-center p-3 bg-white/[0.02] rounded-2xl border border-white/[0.05]">
            <p className={`text-${color}-400 font-black text-xl`}>{value}</p>
            <p className="text-neutral-600 text-[9px] mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Sources */}
      <div className="space-y-2">
        <p className="text-neutral-500 text-[10px] font-black uppercase tracking-widest">
          {signals.length} Independent Sources
        </p>
        {signals.map((s, i) => (
          <div key={i} className="p-3 bg-white/[0.02] border border-white/[0.05] rounded-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-white text-xs font-bold truncate">{s.title}</p>
                <p className="text-neutral-600 text-[9px] mt-0.5">{s.language} · {s.creatorType}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-emerald-400 font-black text-xs">{Math.round(s.likeToViewRatio * 100)}%</p>
                <p className="text-neutral-700 text-[9px]">like ratio</p>
              </div>
            </div>
            {/* Positive outcome comments */}
            {s.topComments.filter(c => c.hasTriedIt && c.sentiment === "positive_outcome").slice(0, 1).map((c, j) => (
              <div key={j} className="mt-2 p-2 bg-emerald-500/5 border border-emerald-500/15 rounded-lg">
                <p className="text-emerald-400/80 text-[10px] italic">"{c.text.slice(0, 80)}..."</p>
                {c.extractedOutcome && (
                  <p className="text-emerald-500 text-[9px] font-bold mt-0.5">
                    ✓ {c.extractedOutcome}
                    {c.locationMentioned ? ` · ${c.locationMentioned}` : ""}
                  </p>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* Pipeline recommendation */}
      <div className={`p-4 rounded-2xl border ${result.recommended_for_pipeline ? "bg-emerald-500/10 border-emerald-500/25" : "bg-amber-500/10 border-amber-500/25"}`}>
        <div className="flex items-center gap-2 mb-2">
          {result.recommended_for_pipeline
            ? <CheckCircle size={14} className="text-emerald-400 shrink-0" />
            : <AlertTriangle size={14} className="text-amber-400 shrink-0" />
          }
          <p className={`font-black text-xs ${result.recommended_for_pipeline ? "text-emerald-400" : "text-amber-400"}`}>
            {result.recommended_for_pipeline ? "Ready for 5-Layer Pipeline" : "More evidence needed"}
          </p>
        </div>
        <p className="text-neutral-400 text-[10px] leading-relaxed">{result.pipeline_entry_reason}</p>
        {result.recommended_for_pipeline && (
          <button className="mt-3 w-full py-2.5 bg-emerald-500 text-black font-black text-[10px] uppercase tracking-widest rounded-xl hover:bg-emerald-400 transition-all flex items-center justify-center gap-2">
            <Layers size={12} />
            Send Through 5 Judgment Layers
          </button>
        )}
      </div>

      <button
        onClick={onReset}
        className="w-full py-3 bg-white/[0.03] border border-white/[0.06] text-neutral-500 font-bold text-xs uppercase tracking-widest rounded-2xl hover:bg-white/[0.06] transition-all"
      >
        Search Another Remedy
      </button>
    </div>
  );
}
