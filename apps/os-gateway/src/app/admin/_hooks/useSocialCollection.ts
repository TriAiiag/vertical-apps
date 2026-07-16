import { useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import type { SocialSignal, PreVerifiedRemedy } from "../_utils/social-collector.utils";

// ── HOOK: useSocialCollection ───────────────────────────────────────
// Manages all state and the runCollection async flow for the
// Social Knowledge Collector feature.

interface UseSocialCollectionReturn {
  crop: string;
  setCrop: (v: string) => void;
  problem: string;
  setProblem: (v: string) => void;
  searching: boolean;
  stage: "idle" | "searching" | "analyzing" | "result";
  progress: string[];
  result: PreVerifiedRemedy | null;
  signals: SocialSignal[];
  runCollection: () => Promise<void>;
  reset: () => void;
}

export function useSocialCollection(
  onRemedyFound?: (remedy: PreVerifiedRemedy) => void
): UseSocialCollectionReturn {
  const [crop, setCrop] = useState("");
  const [problem, setProblem] = useState("");
  const [searching, setSearching] = useState(false);
  const [stage, setStage] = useState<"idle" | "searching" | "analyzing" | "result">("idle");
  const [progress, setProgress] = useState<string[]>([]);
  const [result, setResult] = useState<PreVerifiedRemedy | null>(null);
  const [signals, setSignals] = useState<SocialSignal[]>([]);

  const addProgress = (msg: string) => setProgress(p => [...p, msg]);

  const reset = () => {
    setStage("idle");
    setProgress([]);
    setResult(null);
    setSignals([]);
    setCrop("");
    setProblem("");
  };

  const runCollection = async () => {
    if (!crop.trim() || !problem.trim()) return;
    setStage("searching");
    setProgress([]);
    setResult(null);

    // Initial setup
    addProgress(`Configuring search query for "${crop} — ${problem}"...`);
    await new Promise(r => setTimeout(r, 400));

    // Use centralized supabase client
    const supabase = getSupabaseBrowserClient();

    addProgress(`Searching Jayeone Knowledge Vault for exact agricultural matches...`);

    // Perform ILIKE search against knowledge_vault
    // .limit(50) added to prevent unbounded queries
    const { data: vaultData, error } = await supabase
      .from('knowledge_vault')
      .select('*')
      .ilike('crop_name', `%${crop.trim().toLowerCase()}%`)
      .ilike('disease_name', `%${problem.trim().toLowerCase()}%`)
      .limit(50);

    if (error) {
      addProgress(`Error connecting to vault: ${error.message}`);
      setStage("idle");
      return;
    }

    if (!vaultData || vaultData.length === 0) {
      addProgress(`No direct matches found in Knowledge Vault for ${crop} + ${problem}. (Fallback to social scrape pending)`);
      setStage("idle");
      console.warn("No remedies found in the Knowledge Vault. Social web scraping fallback not implemented in this version.");
      return;
    }

    addProgress(`Found ${vaultData.length} relevant entries in the Knowledge Vault.`);
    await new Promise(r => setTimeout(r, 500));

    const primaryMatch = vaultData[0];

    // Map the database row to our PreVerifiedRemedy interface to maintain UI layout
    // We mock the signals array for now since they are directly loaded from DB
    const mockSignal: SocialSignal = {
      source: 'forum',
      url: '#/knowledge-vault',
      title: `Vault Entry: ${primaryMatch.crop_name} ${primaryMatch.disease_name}`,
      language: 'English',
      views: (primaryMatch.times_prescribed ?? 5) * 100,
      likes: (primaryMatch.times_prescribed ?? 5) * 10,
      shares: 0,
      comments: primaryMatch.times_prescribed ?? 2,
      likeToViewRatio: 0.1,
      publishedAt: primaryMatch.created_at || new Date().toISOString(),
      topComments: [
        { text: `Verified in system with status: ${primaryMatch.status}`, language: 'English', sentiment: 'positive_outcome', hasTriedIt: true, extractedOutcome: "Verified in Vault", likes: 10 }
      ],
      crossPlatformMatches: 1,
      creatorType: 'researcher'
    };

    setSignals([mockSignal]);

    addProgress(`Synthesizing vault data and formatting remedy logic...`);
    await new Promise(r => setTimeout(r, 400));

    const trustScore = primaryMatch.trust_score || (primaryMatch.status === 'verified' ? 95 : 45);

    const preVerified: PreVerifiedRemedy = {
      topic: `${primaryMatch.crop_name} — ${primaryMatch.disease_name}`,
      remedy_text: primaryMatch.remedy,
      crop: primaryMatch.crop_name,
      language_origin: "knowledge_vault",
      signals: [mockSignal],
      social_trust_score: Math.round(trustScore),
      convergence_score: Math.round(trustScore * 0.9),
      outcome_comment_count: primaryMatch.times_prescribed || 0,
      positive_outcome_rate: (primaryMatch.success_rate || 50) / 100,
      climate_mentions: ["System Wide"],
      recommended_for_pipeline: trustScore >= 50,
      pipeline_entry_reason: `Found in internal Knowledge Vault. Trust Score: ${trustScore}, Times Prescribed: ${primaryMatch.times_prescribed}`
    };

    addProgress(`Ready. Presenting verified entry from vault.`);

    setResult(preVerified);
    setStage("result");
    onRemedyFound?.(preVerified);
  };

  return {
    crop, setCrop,
    problem, setProblem,
    searching,
    stage,
    progress,
    result,
    signals,
    runCollection,
    reset,
  };
}
