"use client";

// ═══════════════════════════════════════════════════════════════════
// JAYEONE OS — MOLECULAR KNOWLEDGE VALIDATOR
//
// Truth does not care about view counts.
// A remedy is valid because its molecules work — not because
// 500k people watched a video about it.
//
// Three independent axes of truth:
//   Axis 1 — Molecular Validity    (phytochemistry)
//   Axis 2 — Evidence Breadth      (independent sources, not popularity)
//   Axis 3 — Outcome Specificity   (detail of reported results)
//
// High views + low likes → still analyzed, not discarded
// Low views + deep knowledge → scored equally on merit
// ═══════════════════════════════════════════════════════════════════

import { useState } from "react";
import { FlaskConical, Eye, FileText, Loader2, ChevronDown, ChevronUp, CheckCircle, AlertTriangle, Info } from "lucide-react";

import { PHYTOCHEM_DB } from "../../lib/ai/phytochem-db";

// ── MOLECULAR VALIDATOR VIA CLAUDE ─────────────────────────────────

async function validateMolecularly(
  remedyText: string,
  claimedEffect: string,
  crop: string
): Promise<{
  score: number;
  identified_ingredients: string[];
  compound_analysis: Array<{
    ingredient: string;
    known_compounds: string[];
    supports_claim: boolean;
    confidence: "high" | "medium" | "low";
    reasoning: string;
  }>;
  overall_verdict: string;
  knowledge_gaps: string[];
  improvement_suggestions: string[];
}> {

  // Build context from our phytochem DB
  const dbContext = Object.entries(PHYTOCHEM_DB)
    .map(([key, val]) => `${key}: compounds=${val.compounds.join(", ")}; effective_against=${val.effective_against.join(", ")}`)
    .join("\n");

  const res = await fetch("/api/ai/anthropic-proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: `You are a plant biochemist and phytochemist specializing in traditional and natural farming remedies.

Your job: analyze remedies at the molecular level. Does the chemistry support the claim?

Known phytochemical reference:
${dbContext}

Be generous with traditional remedies — many were empirically discovered before science explained them.
If science does not yet explain a traditional remedy, note it as "mechanism not yet characterized" rather than invalid.

Return ONLY JSON:
{
  "score": 0-100,
  "identified_ingredients": ["neem oil", "garlic"],
  "compound_analysis": [
    {
      "ingredient": "neem oil",
      "known_compounds": ["Azadirachtin", "Nimbin"],
      "supports_claim": true,
      "confidence": "high",
      "reasoning": "Azadirachtin disrupts insect hormone system — directly supports aphid control claim"
    }
  ],
  "overall_verdict": "Strong molecular basis. Neem azadirachtin + garlic allicin together provide complementary mechanisms against aphids.",
  "knowledge_gaps": ["optimal ratio not established", "effect on beneficial insects not documented"],
  "improvement_suggestions": ["add soap solution as emulsifier for better adhesion", "apply at dusk to prevent UV degradation"]
}`,
      messages: [{
        role: "user",
        content: `Remedy: ${remedyText}\nClaimed effect: ${claimedEffect}\nCrop: ${crop}\n\nAnalyze the molecular basis.`
      }]
    })
  });

  try {
    const data = await res.json();
    const text = data.content?.[0]?.text || "{}";
    return JSON.parse(text.replace(/```json|```/g, "").trim());
  } catch {
    return {
      score: 50, identified_ingredients: [], compound_analysis: [],
      overall_verdict: "Analysis pending", knowledge_gaps: [], improvement_suggestions: []
    };
  }
}

// ── THREE-AXIS HONEST SCORER ────────────────────────────────────────

async function scoreKnowledgeEntry(input: {
  remedy_text: string;
  claimed_effect: string;
  crop: string;
  sources: Array<{
    title: string;
    views: number;
    likes: number;
    outcome_comments: Array<{ detail_level: "high" | "medium" | "low"; positive: boolean }>;
  }>;
}): Promise<{
  axis1_molecular: { score: number; detail: string };
  axis2_breadth: { score: number; detail: string };
  axis3_outcomes: { score: number; detail: string };
  final_score: number;
  label: string;
  show_to_farmers: boolean;
  display_note: string;
}> {

  // Axis 1: Molecular (AI validated)
  const molResult = await validateMolecularly(input.remedy_text, input.claimed_effect, input.crop);

  // Axis 2: Evidence breadth — independent sources, NOT weighted by popularity
  // A 200-view video counts the same as a 500k-view video here
  const uniqueSources = input.sources.length;
  const independenceScore = Math.min(100, uniqueSources * 15); // 7 sources = 100

  // Axis 3: Outcome specificity — detail matters more than positivity
  const allOutcomes = input.sources.flatMap(s => s.outcome_comments);
  const highDetailOutcomes = allOutcomes.filter(o => o.detail_level === "high");
  const positiveHighDetail = highDetailOutcomes.filter(o => o.positive).length;
  const outcomeScore = allOutcomes.length === 0 ? 0 :
    (highDetailOutcomes.length * 2 + allOutcomes.filter(o => o.detail_level === "medium").length) /
    (allOutcomes.length * 2) * 100;

  const final_score = Math.round(
    molResult.score * 0.5 +      // Molecular validity: 50% weight — most important
    independenceScore * 0.3 +     // Evidence breadth: 30% weight
    outcomeScore * 0.2            // Outcome specificity: 20% weight
  );

  // Determine label based on which axes are strong
  let label = "";
  let display_note = "";

  if (molResult.score >= 70 && independenceScore >= 60 && outcomeScore >= 60) {
    label = "Fully Verified";
    display_note = "Strong molecular basis, multiple independent sources, detailed outcomes reported.";
  } else if (molResult.score >= 70 && independenceScore < 40) {
    label = "Molecularly Sound — Limited Field Evidence";
    display_note = "The chemistry strongly supports this remedy. Field outcomes are limited — it may be underreported, not ineffective.";
  } else if (molResult.score < 40 && outcomeScore >= 70) {
    label = "Field Proven — Mechanism Unclear";
    display_note = "Many farmers report positive outcomes. The molecular mechanism is not yet well understood. Traditional remedies often work before science explains why.";
  } else if (molResult.score < 40 && independenceScore >= 60) {
    label = "Widely Shared — Plausibility Uncertain";
    display_note = "Many independent sources share this remedy. The chemical mechanism needs more analysis before high-confidence recommendation.";
  } else if (molResult.score >= 70) {
    label = "Theoretically Sound";
    display_note = "Strong molecular basis. Awaiting field verification from farmers in this network.";
  } else {
    label = "Under Review";
    display_note = "Insufficient evidence across all three axes. More data needed.";
  }

  return {
    axis1_molecular: { score: molResult.score, detail: molResult.overall_verdict },
    axis2_breadth: { score: independenceScore, detail: `${uniqueSources} independent sources — each weighted equally regardless of view count` },
    axis3_outcomes: { score: Math.round(outcomeScore), detail: `${allOutcomes.length} outcome reports, ${highDetailOutcomes.length} with high detail` },
    final_score,
    label,
    show_to_farmers: final_score >= 40,
    display_note
  };
}

// ── PHYTOCHEM INGREDIENT LOOKUP ─────────────────────────────────────
function IngredientCard({ name, data }: {
  name: string;
  data: typeof PHYTOCHEM_DB[string];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between p-4 text-left"
      >
        <div>
          <p className="text-white font-black text-sm capitalize">{name.replace(/_/g, " ")}</p>
          <p className="text-emerald-400 text-[10px] mt-0.5">{data.compounds.slice(0, 2).join(", ")}{data.compounds.length > 2 ? " +" + (data.compounds.length - 2) + " more" : ""}</p>
        </div>
        {open ? <ChevronUp size={14} className="text-neutral-500 shrink-0" /> : <ChevronDown size={14} className="text-neutral-500 shrink-0" />}
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-white/[0.04]">
          <div>
            <p className="text-neutral-500 text-[9px] font-black uppercase tracking-widest mb-1.5">Active Compounds</p>
            <div className="flex flex-wrap gap-1">
              {data.compounds.map(c => (
                <span key={c} className="px-2 py-0.5 bg-violet-500/10 border border-violet-500/20 text-violet-400 text-[9px] font-bold rounded-full">{c}</span>
              ))}
            </div>
          </div>
          <div>
            <p className="text-neutral-500 text-[9px] font-black uppercase tracking-widest mb-1.5">Mechanisms</p>
            {data.mechanisms.slice(0, 2).map((m, i) => (
              <p key={i} className="text-neutral-400 text-[10px] leading-relaxed">· {m}</p>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-neutral-500 text-[9px] font-black uppercase tracking-widest mb-1">Works against</p>
              {data.effective_against.slice(0, 4).map(e => (
                <p key={e} className="text-emerald-400 text-[10px]">✓ {e}</p>
              ))}
            </div>
            <div>
              <p className="text-neutral-500 text-[9px] font-black uppercase tracking-widest mb-1">Fails when</p>
              {data.failure_conditions.slice(0, 3).map(f => (
                <p key={f} className="text-red-400/70 text-[10px] leading-tight">· {f.slice(0, 50)}{f.length > 50 ? "..." : ""}</p>
              ))}
            </div>
          </div>
          <div className="p-2 bg-amber-500/5 border border-amber-500/15 rounded-xl">
            <p className="text-amber-400/80 text-[10px]"><span className="font-bold">Optimal:</span> {data.optimal_concentration}</p>
          </div>
          {data.synergistic_with.length > 0 && (
            <p className="text-blue-400/70 text-[10px]">
              Stronger with: {data.synergistic_with.map(s => s.replace(/_/g, " ")).join(", ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── MAIN COMPONENT ──────────────────────────────────────────────────
export default function MolecularKnowledgeValidator() {
  const [remedy, setRemedy] = useState("");
  const [effect, setEffect] = useState("");
  const [crop, setCrop] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof scoreKnowledgeEntry>> | null>(null);
  const [molDetail, setMolDetail] = useState<Awaited<ReturnType<typeof validateMolecularly>> | null>(null);
  const [activeTab, setActiveTab] = useState<"validate" | "library">("validate");

  const runAnalysis = async () => {
    if (!remedy.trim() || !effect.trim()) return;
    setAnalyzing(true);
    setResult(null);

    const mol = await validateMolecularly(remedy, effect, crop);
    setMolDetail(mol);

    const scored = await scoreKnowledgeEntry({
      remedy_text: remedy,
      claimed_effect: effect,
      crop,
      sources: [
        // Demo: two sources, one high-view low-like, one low-view high knowledge
        { title: "High view video", views: 500000, likes: 200, outcome_comments: [{ detail_level: "low", positive: true }] },
        { title: "Low view deep knowledge", views: 800, likes: 600, outcome_comments: [{ detail_level: "high", positive: true }, { detail_level: "high", positive: true }] },
      ]
    });

    setResult(scored);
    setAnalyzing(false);
  };

  const axisConfig = [
    { key: "axis1_molecular", label: "Molecular Validity", icon: FlaskConical, color: "violet", weight: "50%" },
    { key: "axis2_breadth", label: "Evidence Breadth", icon: Eye, color: "blue", weight: "30%" },
    { key: "axis3_outcomes", label: "Outcome Specificity", icon: FileText, color: "emerald", weight: "20%" },
  ] as const;

  return (
    <div className="bg-neutral-900 border border-white/[0.06] rounded-3xl overflow-hidden max-w-lg mx-auto">
      <div className="px-5 pt-5 pb-0 border-b border-white/[0.04]">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-2xl bg-violet-500/15 border border-violet-500/20 flex items-center justify-center">
            <FlaskConical size={18} className="text-violet-400" />
          </div>
          <div>
            <p className="text-white font-black text-sm">Molecular Knowledge Engine</p>
            <p className="text-violet-400 text-[10px] font-bold uppercase tracking-widest">Truth does not care about view counts</p>
          </div>
        </div>
        <div className="flex gap-1 pb-0">
          {[{ key: "validate", label: "Validate Remedy" }, { key: "library", label: "Ingredient Library" }].map(t => (
            <button key={t.key} onClick={() => setActiveTab(t.key as "validate" | "library")}
              className={`flex-1 py-2.5 text-[11px] font-black uppercase tracking-widest rounded-t-xl transition-all ${activeTab === t.key ? "bg-white/[0.05] text-white border-t border-x border-white/[0.08]" : "text-neutral-600 hover:text-neutral-400"}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {activeTab === "validate" && (
          <>
            {!result && !analyzing && (
              <div className="space-y-3">
                <div className="p-3 bg-blue-500/5 border border-blue-500/15 rounded-xl flex items-start gap-2">
                  <Info size={12} className="text-blue-400 mt-0.5 shrink-0" />
                  <p className="text-blue-400/80 text-[10px] leading-relaxed">
                    A 500k-view video with 200 likes is analyzed the same as a 200-view video with deep knowledge.
                    The molecules are the judge — not the algorithm.
                  </p>
                </div>
                <textarea value={remedy} onChange={e => setRemedy(e.target.value)}
                  placeholder="Describe the remedy fully — what ingredients, quantities, how to prepare, how to apply..."
                  rows={3} className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-3 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-violet-500/40 resize-none" />
                <div className="grid grid-cols-2 gap-3">
                  <input value={effect} onChange={e => setEffect(e.target.value)} placeholder="Claimed effect (e.g. kills aphids)"
                    className="bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2.5 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-violet-500/40" />
                  <input value={crop} onChange={e => setCrop(e.target.value)} placeholder="Crop (optional)"
                    className="bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2.5 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-violet-500/40" />
                </div>
                <button onClick={runAnalysis} disabled={!remedy.trim() || !effect.trim()}
                  className="w-full py-4 bg-violet-500 text-white font-black text-sm uppercase tracking-widest rounded-2xl hover:bg-violet-400 transition-all disabled:opacity-40 flex items-center justify-center gap-2">
                  <FlaskConical size={16} /> Analyze Molecules
                </button>
              </div>
            )}

            {analyzing && (
              <div className="py-8 flex flex-col items-center gap-3">
                <div className="w-14 h-14 rounded-full bg-violet-500/15 border border-violet-500/20 flex items-center justify-center">
                  <Loader2 size={24} className="text-violet-400 animate-spin" />
                </div>
                <p className="text-white font-black text-sm">Analyzing compounds...</p>
                <p className="text-neutral-500 text-xs text-center">Identifying active ingredients · Checking mechanisms · Cross-referencing phytochemistry</p>
              </div>
            )}

            {result && molDetail && (
              <div className="space-y-4">
                {/* Final verdict */}
                <div className={`p-4 rounded-2xl border ${result.final_score >= 70 ? "bg-emerald-500/10 border-emerald-500/25" : result.final_score >= 40 ? "bg-amber-500/10 border-amber-500/25" : "bg-red-500/10 border-red-500/25"}`}>
                  <div className="flex items-center justify-between mb-1">
                    <p className={`font-black text-sm ${result.final_score >= 70 ? "text-emerald-400" : result.final_score >= 40 ? "text-amber-400" : "text-red-400"}`}>{result.label}</p>
                    <span className="text-white font-black text-xl">{result.final_score}</span>
                  </div>
                  <p className="text-neutral-400 text-xs leading-relaxed">{result.display_note}</p>
                </div>

                {/* Three axes */}
                {axisConfig.map(({ key, label, icon: Icon, color, weight }) => {
                  const axis = result[key];
                  return (
                    <div key={key} className={`p-3.5 bg-${color}-500/5 border border-${color}-500/15 rounded-2xl`}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <Icon size={13} className={`text-${color}-400`} />
                          <p className={`text-${color}-400 font-black text-xs`}>{label}</p>
                          <span className={`text-[8px] px-1.5 py-0.5 bg-${color}-500/15 text-${color}-400/70 rounded-full font-bold`}>{weight} weight</span>
                        </div>
                        <span className="text-white font-black text-sm">{axis.score}/100</span>
                      </div>
                      <p className="text-neutral-500 text-[10px] leading-relaxed">{axis.detail}</p>
                    </div>
                  );
                })}

                {/* Compound detail */}
                {molDetail.compound_analysis.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-neutral-500 text-[10px] font-black uppercase tracking-widest">Compound Analysis</p>
                    {molDetail.compound_analysis.map((c, i) => (
                      <div key={i} className={`p-3 rounded-xl border ${c.supports_claim ? "bg-emerald-500/5 border-emerald-500/15" : "bg-red-500/5 border-red-500/15"}`}>
                        <div className="flex items-center gap-2 mb-1">
                          {c.supports_claim ? <CheckCircle size={11} className="text-emerald-400 shrink-0" /> : <AlertTriangle size={11} className="text-red-400 shrink-0" />}
                          <p className="text-white font-bold text-xs">{c.ingredient}</p>
                          <span className="text-neutral-600 text-[9px]">{c.confidence} confidence</span>
                        </div>
                        <p className="text-neutral-500 text-[10px] leading-relaxed">{c.reasoning}</p>
                      </div>
                    ))}
                  </div>
                )}

                {molDetail.improvement_suggestions.length > 0 && (
                  <div className="p-3 bg-blue-500/5 border border-blue-500/15 rounded-xl">
                    <p className="text-blue-400 text-[10px] font-black uppercase tracking-widest mb-1.5">How to make it stronger</p>
                    {molDetail.improvement_suggestions.map((s, i) => <p key={i} className="text-neutral-400 text-[10px]">· {s}</p>)}
                  </div>
                )}

                <button onClick={() => { setResult(null); setMolDetail(null); setRemedy(""); setEffect(""); setCrop(""); }}
                  className="w-full py-3 bg-white/[0.03] border border-white/[0.06] text-neutral-500 font-bold text-xs uppercase tracking-widest rounded-2xl hover:bg-white/[0.06] transition-all">
                  Analyze Another →
                </button>
              </div>
            )}
          </>
        )}

        {activeTab === "library" && (
          <div className="space-y-2">
            <p className="text-neutral-500 text-[10px] leading-relaxed pb-1">
              Known phytochemistry for natural farming ingredients. This library grows as more remedies are analyzed.
            </p>
            {Object.entries(PHYTOCHEM_DB).map(([name, data]) => (
              <IngredientCard key={name} name={name} data={data} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
