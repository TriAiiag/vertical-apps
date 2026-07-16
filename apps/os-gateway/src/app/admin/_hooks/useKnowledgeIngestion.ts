import { useState } from "react";
import {
  CLIMATE_ZONES,
  runLayer1,
  runLayer2,
  type KnowledgeEntry,
  type KnowledgeStatus,
  type LayerResult,
  type FieldOutcome,
} from "../_utils/knowledge-pipeline.utils";
import { runLayer3, syncEntryToSupabase } from "../_services/knowledge-pipeline.service";

// ── LAYER 4 & 5: Outcome logging & elder voting ─────────────────────
// These accumulate over time from the community — not calculated at ingestion

export function calculateTrustScore(
  layers: LayerResult[],
  outcomes: FieldOutcome[],
  elderVotes: { approve: number; flag: number },
): number {
  if (layers.some(l => l.status === "fail")) return 0;

  let score = 40; // base

  // Layer scores
  const layer3 = layers.find(l => l.layer === 3);
  if (layer3?.status === "pass") score += layer3.score * 0.2;

  // Field outcomes
  const tried = outcomes.filter(o => o.result !== "not_tried");
  if (tried.length > 0) {
    const better = tried.filter(o => o.result === "better").length;
    const fieldScore = (better / tried.length) * 100;
    score += fieldScore * 0.3;
  }

  // Elder votes
  const totalVotes = elderVotes.approve + elderVotes.flag;
  if (totalVotes > 0) {
    const approvalRate = elderVotes.approve / totalVotes;
    score += approvalRate * 20;
  }

  return Math.min(100, Math.round(score));
}

export interface UseKnowledgeIngestionProps {
  submitterName?: string;
  onSubmit?: (entry: KnowledgeEntry) => void;
}

export interface UseKnowledgeIngestionReturn {
  // Form state
  topic: string;
  setTopic: (v: string) => void;
  remedyText: string;
  setRemedyText: (v: string) => void;
  sourceType: KnowledgeEntry["source_type"];
  setSourceType: (v: KnowledgeEntry["source_type"]) => void;
  sourceName: string;
  setSourceName: (v: string) => void;
  cropName: string;
  setCropName: (v: string) => void;
  climateZone: string;
  setClimateZone: (v: string) => void;
  // Pipeline state
  processing: boolean;
  layers: LayerResult[];
  finalEntry: KnowledgeEntry | null;
  stage: "form" | "processing" | "result";
  setStage: (v: "form" | "processing" | "result") => void;
  setLayers: (v: LayerResult[]) => void;
  setFinalEntry: (v: KnowledgeEntry | null) => void;
  setProcessing: (v: boolean) => void;
  // Actions
  runIngestion: () => Promise<void>;
}

export function useKnowledgeIngestion({
  submitterName = "Farmer",
  onSubmit,
}: UseKnowledgeIngestionProps): UseKnowledgeIngestionReturn {
  const [topic, setTopic] = useState("");
  const [remedyText, setRemedyText] = useState("");
  const [sourceType, setSourceType] = useState<KnowledgeEntry["source_type"]>("farmer_proven");
  const [sourceName, setSourceName] = useState("");
  const [cropName, setCropName] = useState("");
  const [climateZone, setClimateZone] = useState(CLIMATE_ZONES[0].id);
  const [processing, setProcessing] = useState(false);
  const [layers, setLayers] = useState<LayerResult[]>([]);
  const [finalEntry, setFinalEntry] = useState<KnowledgeEntry | null>(null);
  const [stage, setStage] = useState<"form" | "processing" | "result">("form");

  const runIngestion = async () => {
    if (!topic.trim() || !remedyText.trim()) return;
    setProcessing(true);
    setStage("processing");
    setLayers([]);

    const results: LayerResult[] = [];

    // Layer 1 — instant
    const l1 = runLayer1(remedyText);
    results.push(l1);
    setLayers([...results]);
    await new Promise(r => setTimeout(r, 600));

    if (l1.status === "fail") {
      setLayers(results);
      setProcessing(false);
      setStage("result");
      setFinalEntry({
        id: crypto.randomUUID(),
        topic, raw_text: remedyText,
        source_type: sourceType, source_name: sourceName,
        language: "te", crop: cropName,
        climate_zone: climateZone, submitted_by: submitterName,
        submitted_at: new Date(), layers: results,
        status: "rejected", field_outcomes: [],
        trust_score: 0, elder_votes: { approve: 0, flag: 0 }
      });
      return;
    }

    // Layer 2 — climate check
    const l2 = runLayer2(remedyText, climateZone);
    results.push(l2);
    setLayers([...results]);
    await new Promise(r => setTimeout(r, 800));

    // Layer 3 — AI plausibility
    const l3 = await runLayer3({ topic, raw_text: remedyText, crop: cropName });
    results.push(l3);
    setLayers([...results]);
    await new Promise(r => setTimeout(r, 400));

    // Layer 4 & 5 — pending (accumulate over time)
    results.push({ layer: 4, status: "pending", score: 0, reasoning: "Awaiting field trials from farmers in this network." });
    results.push({ layer: 5, status: "pending", score: 0, reasoning: "Awaiting review from elder council farmers." });
    setLayers([...results]);

    const allPass = results.filter(r => r.layer <= 3).every(r => r.status !== "fail");
    const trustScore = calculateTrustScore(results, [], { approve: 0, flag: 0 });

    const entry: KnowledgeEntry = {
      id: crypto.randomUUID(),
      topic, raw_text: remedyText,
      source_type: sourceType, source_name: sourceName,
      language: "te", crop: cropName,
      climate_zone: climateZone, submitted_by: submitterName,
      submitted_at: new Date(), layers: results,
      status: allPass ? "provisional" : "rejected",
      field_outcomes: [],
      trust_score: trustScore,
      elder_votes: { approve: 0, flag: 0 }
    };

    setFinalEntry(entry);
    setProcessing(false);
    setStage("result");

    syncEntryToSupabase(entry);

    onSubmit?.(entry);
  };

  return {
    topic, setTopic,
    remedyText, setRemedyText,
    sourceType, setSourceType,
    sourceName, setSourceName,
    cropName, setCropName,
    climateZone, setClimateZone,
    processing, setProcessing,
    layers, setLayers,
    finalEntry, setFinalEntry,
    stage, setStage,
    runIngestion,
  };
}
