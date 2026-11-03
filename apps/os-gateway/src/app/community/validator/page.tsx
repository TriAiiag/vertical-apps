"use client";

import { useState } from "react";
import { FlaskConical, Eye, FileText, Loader2, ChevronDown, ChevronUp, CheckCircle, AlertTriangle, Info, Globe2 } from "lucide-react";
import { PHYTOCHEM_DB } from "@/lib/ai/phytochem-db";

function IngredientCard({ name, data }: { name: string; data: typeof PHYTOCHEM_DB[string]; }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between p-4 text-left">
        <div>
          <p className="text-white font-black text-sm capitalize">{name.replace(/_/g, " ")}</p>
          <p className="text-emerald-400 text-[10px] mt-0.5">{data.compounds.slice(0, 2).join(", ")}{data.compounds.length > 2 ? " +" + (data.compounds.length - 2) + " more" : ""}</p>
        </div>
        {open ? <ChevronUp size={14} className="text-neutral-500 shrink-0" /> : <ChevronDown size={14} className="text-neutral-500 shrink-0" />}
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-white/[0.04]">
          <div className="flex flex-wrap gap-1">
            {data.compounds.map(c => <span key={c} className="px-2 py-0.5 bg-violet-500/10 border border-violet-500/20 text-violet-400 text-[9px] font-bold rounded-full">{c}</span>)}
          </div>
          <div className="p-2 bg-amber-500/5 border border-amber-500/15 rounded-xl">
            <p className="text-amber-400/80 text-[10px]"><span className="font-bold">Optimal:</span> {data.optimal_concentration}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MolecularKnowledgeValidator() {
  const [remedy, setRemedy] = useState("");
  const [effect, setEffect] = useState("");
  const [crop, setCrop] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"validate" | "library">("validate");

  const runAnalysis = async () => {
    if (!remedy.trim() || !effect.trim()) return;
    setAnalyzing(true);
    setResult(null);

    try {
        const res = await fetch("/api/intelligence/validate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                remedy_text: remedy,
                claimed_effect: effect,
                crop,
                sources: [
                    { title: "Local Submission", views: 50, likes: 20, outcome_comments: [{ detail_level: "high", positive: true }] },
                ]
            })
        });
        const data = await res.json();
        if(data.success) {
            setResult(data);
        } else {
            console.warn("Failed to analyze: " + data.error);
        }
    } catch(e) {
        console.error(e);
    } finally {
        setAnalyzing(false);
    }
  };

  const axisConfig = [
    { key: "axis1_molecular", label: "Molecular Validity", icon: FlaskConical, color: "violet", weight: "50%" },
    { key: "axis2_breadth", label: "Evidence Breadth", icon: Eye, color: "blue", weight: "30%" },
    { key: "axis3_outcomes", label: "Outcome Specificity", icon: FileText, color: "emerald", weight: "20%" },
  ] as const;

  return (
    <div className="min-h-screen bg-neutral-950 p-6 md:p-12 font-sans" style={{ fontFamily: "'Noto Sans', sans-serif" }}>
    <div className="bg-neutral-900 border border-white/[0.06] rounded-3xl overflow-hidden max-w-2xl mx-auto shadow-2xl">
      <div className="px-6 pt-6 pb-0 border-b border-white/[0.04]">
        <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-500/20 flex items-center justify-center">
                <Globe2 size={20} className="text-violet-400" />
            </div>
            <div>
                <p className="text-white font-black text-lg">Global Knowledge Validator</p>
                <p className="text-violet-400 text-xs font-bold uppercase tracking-widest mt-0.5">Submit Indigenous Agritech Formulations</p>
            </div>
            </div>
        </div>
        <div className="flex gap-2 pb-0">
          {[{ key: "validate", label: "Submit Remedy" }, { key: "library", label: "Phytochemistry DB" }].map(t => (
            <button key={t.key} onClick={() => setActiveTab(t.key as "validate" | "library")}
              className={`px-6 py-3 text-xs font-black uppercase tracking-widest rounded-t-xl transition-all \${activeTab === t.key ? "bg-white/[0.05] text-white border-t border-x border-white/[0.08]" : "text-neutral-600 hover:text-neutral-400"}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-6 space-y-5 bg-black/20">
        {activeTab === "validate" && (
          <>
            {!result && !analyzing && (
              <div className="space-y-4">
                <div className="p-4 bg-blue-500/5 border border-blue-500/15 rounded-xl flex items-start gap-3">
                  <Info size={16} className="text-blue-400 mt-0.5 shrink-0" />
                  <p className="text-blue-400/80 text-xs leading-relaxed">
                    Submit organic remedies from LATAM, Africa, or Asia. The Agent Swarm will analyze the chemical validity. Over 70% confidence automatically syncs to the global RAG Database.
                  </p>
                </div>
                <textarea value={remedy} onChange={e => setRemedy(e.target.value)}
                  placeholder="Describe the remedy fully (e.g. 1kg fermented Neem mixed with cow urine, 2 weeks aged...)"
                  rows={4} className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-3 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-violet-500/40 resize-none" />
                <div className="grid grid-cols-2 gap-4">
                  <input value={effect} onChange={e => setEffect(e.target.value)} placeholder="Claimed effect (e.g. kills aphids)"
                    className="bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-3 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-violet-500/40" />
                  <input value={crop} onChange={e => setCrop(e.target.value)} placeholder="Applicable Crop (optional)"
                    className="bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-3 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-violet-500/40" />
                </div>
                <button onClick={runAnalysis} disabled={!remedy.trim() || !effect.trim()}
                  className="w-full py-4 mt-2 bg-violet-600 text-white font-black text-sm uppercase tracking-widest rounded-xl hover:bg-violet-500 transition-all disabled:opacity-40 flex items-center justify-center gap-2">
                  <FlaskConical size={18} /> Analyze with Swarm
                </button>
              </div>
            )}

            {analyzing && (
              <div className="py-12 flex flex-col items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-violet-500/15 border border-violet-500/20 flex items-center justify-center">
                  <Loader2 size={28} className="text-violet-400 animate-spin" />
                </div>
                <p className="text-white font-black text-base">Swarm is cross-referencing Phytochemistry DB...</p>
                <p className="text-neutral-500 text-sm text-center">Identifying active ingredients · Checking mathematical thresholds</p>
              </div>
            )}

            {result && result.result && (
              <div className="space-y-5">
                <div className={`p-5 rounded-2xl border \${result.result.final_score >= 70 ? "bg-emerald-500/10 border-emerald-500/25" : result.result.final_score >= 40 ? "bg-amber-500/10 border-amber-500/25" : "bg-red-500/10 border-red-500/25"}`}>
                  <div className="flex items-center justify-between mb-2">
                    <p className={`font-black text-base \${result.result.final_score >= 70 ? "text-emerald-400" : result.result.final_score >= 40 ? "text-amber-400" : "text-red-400"}`}>
                        {result.result.label}
                    </p>
                    <span className="text-white font-black text-2xl">{result.result.final_score}%</span>
                  </div>
                  <p className="text-neutral-400 text-sm leading-relaxed mb-4">The agent swarm evaluated the submission across 3 axes of evidence.</p>
                  
                  {result.ingestedToVault && (
                      <div className="inline-flex items-center gap-2 bg-emerald-500/20 text-emerald-300 px-3 py-1.5 rounded-lg text-xs font-bold border border-emerald-500/30">
                          <CheckCircle size={14} /> Remedy passed thresholds &amp; automatically ingested into Global RAG Vault.
                      </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {axisConfig.map(({ key, label, icon: Icon, color, weight }) => {
                    const axis = result.result[key];
                    if(!axis) return null;
                    return (
                        <div key={key} className={`p-4 bg-\${color}-500/5 border border-\${color}-500/15 rounded-2xl`}>
                        <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                            <Icon size={16} className={`text-\${color}-400`} />
                            <p className={`text-\${color}-400 font-black text-sm`}>{label}</p>
                            </div>
                        </div>
                        <span className="text-white font-black text-lg">{axis.score}/100</span>
                        <p className="text-neutral-500 text-xs mt-2">{axis.detail}</p>
                        </div>
                    );
                    })}
                </div>

                <button onClick={() => { setResult(null); setRemedy(""); setEffect(""); setCrop(""); }}
                  className="w-full mt-4 py-4 bg-white/[0.03] border border-white/[0.06] text-neutral-400 font-bold text-sm uppercase tracking-widest rounded-xl hover:bg-white/[0.06] hover:text-white transition-all">
                  Submit Another Remedy →
                </button>
              </div>
            )}
          </>
        )}

        {activeTab === "library" && (
          <div className="space-y-3">
            <p className="text-neutral-500 text-sm leading-relaxed pb-2">
              The Agent Swarm's active phytochemistry reference library. This expands as more global remedies are mathematically proven.
            </p>
            {Object.entries(PHYTOCHEM_DB).map(([name, data]) => (
              <IngredientCard key={name} name={name} data={data} />
            ))}
          </div>
        )}
      </div>
    </div>
    </div>
  );
}
