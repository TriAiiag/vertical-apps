"use client";

import {
  CheckCircle, XCircle, Clock, Loader2,
  Send, Database, Leaf,
} from "lucide-react";
import { CLIMATE_ZONES, LAYER_CONFIG } from "../_utils/knowledge-pipeline.utils";
import { useKnowledgeIngestion } from "../_hooks/useKnowledgeIngestion";
import type { KnowledgeEntry, LayerStatus } from "../_utils/knowledge-pipeline.utils";

// ── SUBMISSION FORM ─────────────────────────────────────────────────

export function KnowledgeSubmissionForm({
  onSubmit,
  submitterName = "Farmer"
}: {
  onSubmit?: (entry: KnowledgeEntry) => void;
  submitterName?: string;
}) {
  const {
    topic, setTopic,
    remedyText, setRemedyText,
    sourceType, setSourceType,
    sourceName, setSourceName,
    cropName, setCropName,
    climateZone, setClimateZone,
    processing,
    layers,
    finalEntry,
    stage, setStage,
    setTopic: resetTopic,
    setRemedyText: resetRemedy,
    setLayers,
    setFinalEntry,
    setProcessing,
    runIngestion,
  } = useKnowledgeIngestion({ submitterName, onSubmit });

  const layerColor = (status: LayerStatus, color: string) => ({
    pass: `bg-${color}-500/10 border-${color}-500/30 text-${color}-400`,
    fail: "bg-red-500/10 border-red-500/30 text-red-400",
    pending: "bg-white/5 border-white/10 text-neutral-500",
    skip: "bg-white/5 border-white/10 text-neutral-700",
  })[status];

  return (
    <div className="bg-neutral-900 border border-white/[0.06] rounded-3xl overflow-hidden max-w-lg mx-auto">

      {/* Header */}
      <div className="px-5 pt-5 pb-4 border-b border-white/[0.04] bg-gradient-to-r from-violet-500/5 to-transparent">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-violet-500/15 border border-violet-500/20 flex items-center justify-center">
            <Database size={18} className="text-violet-400" />
          </div>
          <div>
            <p className="text-white font-black text-sm">Add To Knowledge Base</p>
            <p className="text-violet-400 text-[10px] font-bold uppercase tracking-widest">
              5-Layer Judgment Pipeline
            </p>
          </div>
        </div>
        <p className="text-neutral-500 text-[11px] mt-3 leading-relaxed">
          Any remedy from any source can be submitted. It passes through 5 layers of judgment before reaching a farmer. Chemical methods are rejected at Layer 1, no exceptions.
        </p>
      </div>

      <div className="p-5 space-y-5">

        {/* ── FORM ── */}
        {stage === "form" && (
          <div className="space-y-4">

            <div>
              <label htmlFor="ksf-topic" className="text-neutral-500 text-[10px] font-black uppercase tracking-widest block mb-1.5">
                What problem does this solve? *
              </label>
              <input
                id="ksf-topic"
                value={topic}
                onChange={e => setTopic(e.target.value)}
                placeholder="e.g. Stem borer in tomato, Leaf curl in chilli..."
                className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-3 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-violet-500/40 transition-colors"
              />
            </div>

            <div>
              <label htmlFor="ksf-remedy" className="text-neutral-500 text-[10px] font-black uppercase tracking-widest block mb-1.5">
                The Remedy — What to Do *
              </label>
              <textarea
                id="ksf-remedy"
                value={remedyText}
                onChange={e => setRemedyText(e.target.value)}
                placeholder="Write the remedy in full. Include quantities, timing, how to prepare, how to apply. More detail = better judgment by the layers."
                rows={4}
                className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-3 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-violet-500/40 transition-colors resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ksf-crop" className="text-neutral-500 text-[10px] font-black uppercase tracking-widest block mb-1.5">
                  Crop
                </label>
                <input
                  id="ksf-crop"
                  value={cropName}
                  onChange={e => setCropName(e.target.value)}
                  placeholder="Tomato, Gongura..."
                  className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2.5 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-violet-500/40 transition-colors"
                />
              </div>
              <div>
                <label htmlFor="ksf-source-type" className="text-neutral-500 text-[10px] font-black uppercase tracking-widest block mb-1.5">
                  Source Type
                </label>
                <select
                  id="ksf-source-type"
                  value={sourceType}
                  onChange={e => setSourceType(e.target.value as KnowledgeEntry["source_type"])}
                  className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2.5 text-white text-sm outline-none focus:border-violet-500/40 transition-colors appearance-none"
                >
                  <option value="farmer_proven">Farmer Proven ⭐</option>
                  <option value="ancient_text">Ancient Text</option>
                  <option value="youtube">YouTube / Video</option>
                  <option value="research_paper">Research Paper</option>
                  <option value="whatsapp_forward">WhatsApp Forward</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ksf-climate-zone" className="text-neutral-500 text-[10px] font-black uppercase tracking-widest block mb-1.5">
                Climate Zone (where this was proven)
              </label>
              <select
                id="ksf-climate-zone"
                value={climateZone}
                onChange={e => setClimateZone(e.target.value)}
                className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2.5 text-white text-sm outline-none focus:border-violet-500/40 transition-colors"
              >
                {CLIMATE_ZONES.map(z => (
                  <option key={z.id} value={z.id}>{z.label}</option>
                ))}
              </select>
            </div>

            <button
              onClick={runIngestion}
              disabled={!topic.trim() || !remedyText.trim()}
              className="w-full py-4 bg-violet-500 text-white font-black text-sm uppercase tracking-widest rounded-2xl hover:bg-violet-400 active:scale-[0.98] transition-all shadow-lg shadow-violet-500/20 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <Send size={16} />
              Submit Through 5 Layers
            </button>

            <p className="text-neutral-700 text-[10px] text-center">
              Any language accepted · Any source · Chemical methods rejected at Layer 1
            </p>
          </div>
        )}

        {/* ── PROCESSING — show layers running live ── */}
        {(stage === "processing" || stage === "result") && (
          <div className="space-y-3">
            <p className="text-neutral-500 text-[10px] font-black uppercase tracking-widest">
              Running Judgment Layers...
            </p>

            {LAYER_CONFIG.map(({ layer, name, icon: Icon, color, description }) => {
              const result = layers.find(l => l.layer === layer);
              const isRunning = processing && !result && layers.length >= layer - 1;

              return (
                <div key={layer} className={`p-3.5 rounded-2xl border transition-all ${
                  result ? (
                    result.status === "pass"
                      ? `bg-${color}-500/8 border-${color}-500/20`
                      : result.status === "fail"
                      ? "bg-red-500/8 border-red-500/20"
                      : "bg-white/[0.02] border-white/[0.06]"
                  ) : isRunning
                    ? "bg-amber-500/5 border-amber-500/20 animate-pulse"
                    : "bg-white/[0.02] border-white/[0.04] opacity-40"
                }`}>
                  <div className="flex items-center gap-3">
                    {/* Status icon */}
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      result?.status === "pass" ? `bg-${color}-500/20` :
                      result?.status === "fail" ? "bg-red-500/20" :
                      result?.status === "pending" ? "bg-white/5" :
                      isRunning ? "bg-amber-500/20" : "bg-white/5"
                    }`}>
                      {isRunning
                        ? <Loader2 size={14} className="text-amber-400 animate-spin" />
                        : result?.status === "pass"
                        ? <CheckCircle size={14} className={`text-${color}-400`} />
                        : result?.status === "fail"
                        ? <XCircle size={14} className="text-red-400" />
                        : result?.status === "pending"
                        ? <Clock size={14} className="text-neutral-500" />
                        : <Icon size={14} className="text-neutral-700" />
                      }
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className={`font-black text-xs ${
                          result?.status === "pass" ? `text-${color}-400` :
                          result?.status === "fail" ? "text-red-400" :
                          result?.status === "pending" ? "text-neutral-500" :
                          "text-neutral-700"
                        }`}>
                          Layer {layer} — {name}
                        </p>
                        {result && result.status !== "pending" && (
                          <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                            result.status === "pass" ? `bg-${color}-500/20 text-${color}-400` : "bg-red-500/20 text-red-400"
                          }`}>
                            {result.status === "pass" ? `${result.score}/100` : "REJECTED"}
                          </span>
                        )}
                        {result?.status === "pending" && (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-white/5 text-neutral-600">
                            PENDING
                          </span>
                        )}
                      </div>
                      {result && (
                        <p className="text-neutral-600 text-[10px] mt-0.5 leading-relaxed">
                          {result.reasoning}
                        </p>
                      )}
                      {!result && !isRunning && (
                        <p className="text-neutral-700 text-[10px]">{description}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Final verdict */}
            {stage === "result" && finalEntry && (
              <div className={`p-4 rounded-2xl border ${
                finalEntry.status === "rejected"
                  ? "bg-red-500/10 border-red-500/30"
                  : finalEntry.status === "provisional"
                  ? "bg-amber-500/10 border-amber-500/30"
                  : "bg-emerald-500/10 border-emerald-500/30"
              }`}>
                <div className="flex items-center justify-between mb-2">
                  <p className={`font-black text-sm ${
                    finalEntry.status === "rejected" ? "text-red-400" :
                    finalEntry.status === "provisional" ? "text-amber-400" : "text-emerald-400"
                  }`}>
                    {finalEntry.status === "rejected" && "❌ Entry Rejected"}
                    {finalEntry.status === "provisional" && "⏳ Provisional — Awaiting Field Trials"}
                    {finalEntry.status === "verified" && "✅ Verified Entry"}
                  </p>
                  <span className="text-white font-black text-sm">
                    Trust: {finalEntry.trust_score}/100
                  </span>
                </div>
                <p className="text-neutral-400 text-xs leading-relaxed">
                  {finalEntry.status === "rejected" &&
                    "This remedy did not pass the minimum judgment layers and will not be shown to farmers."}
                  {finalEntry.status === "provisional" &&
                    "This remedy passed chemical, climate, and plausibility checks. It will be shown to farmers with a 'provisional' label until 5+ farmers log real outcomes."}
                </p>
                {finalEntry.status === "provisional" && (
                  <div className="mt-3 flex items-center gap-2 text-amber-400/70 text-[10px]">
                    <Leaf size={11} />
                    <span>Next: Farmers who try this remedy log their outcome → trust score rises automatically</span>
                  </div>
                )}
              </div>
            )}

            {stage === "result" && (
              <button
                onClick={() => {
                  setStage("form");
                  setTopic(""); setRemedyText(""); setLayers([]);
                  setFinalEntry(null); setProcessing(false);
                }}
                className="w-full py-3 bg-white/[0.03] border border-white/[0.06] text-neutral-500 font-bold text-xs uppercase tracking-widest rounded-2xl hover:bg-white/[0.06] transition-all"
              >
                Submit Another Remedy
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
