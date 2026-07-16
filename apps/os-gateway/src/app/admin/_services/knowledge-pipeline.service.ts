import { getSupabaseBrowserClient } from "@/lib/supabase";
import type { KnowledgeEntry, KnowledgeStatus, LayerResult } from "../_utils/knowledge-pipeline.utils";

// ── LAYER 3: Biological plausibility — via Claude API ──────────────
export async function runLayer3(entry: { topic: string; raw_text: string; crop?: string }): Promise<LayerResult> {
  try {
    const res = await fetch("/api/ai/anthropic-proxy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1000,
        system: `You are a plant scientist and agronomist specializing in natural/organic farming.
Your job is to evaluate whether a proposed farming remedy is biologically plausible.

A remedy is plausible if:
- The active compounds have known mechanisms that could achieve the claimed effect
- The application method is scientifically reasonable  
- There is historical or empirical basis (even if informal)
- It does not contradict basic plant biology

A remedy is implausible if:
- It has no conceivable mechanism of action
- It contradicts known plant biology
- It relies on magical or impossible claims

Be generous with traditional and ancestral remedies — many were discovered empirically before science explained them.

Return ONLY JSON:
{
  "plausible": true/false,
  "score": 0-100,
  "mechanism": "Brief explanation of why/why not this works biologically",
  "historical_basis": "Any known traditional use or research support"
}`,
        messages: [{
          role: "user",
          content: `Remedy topic: ${entry.topic}
Crop/target: ${entry.crop || "General"}
Remedy text: ${entry.raw_text}

Is this biologically plausible?`
        }]
      })
    });

    const data = await res.json();
    const text = data.content?.[0]?.text || "{}";
    const parsed = JSON.parse(text.replace(/```json|```/g, "").trim());

    return {
      layer: 3,
      status: parsed.plausible ? "pass" : "fail",
      score: parsed.score ?? 50,
      reasoning: `${parsed.mechanism} ${parsed.historical_basis ? `Historical basis: ${parsed.historical_basis}` : ""}`,
      checked_at: new Date(),
    };
  } catch {
    return {
      layer: 3, status: "pending", score: 50,
      reasoning: "AI review pending — entry held for manual review.",
      checked_at: new Date(),
    };
  }
}

// ── Persist a finished knowledge entry to Supabase via the ingest API ──
export async function syncEntryToSupabase(entry: KnowledgeEntry): Promise<void> {
  // Wire KB trust scores to Supabase!
  return fetch('/api/knowledge/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry)
  })
  .then(res => {
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
  });
}

// ── Elder-council vote — reads current values then writes back ──────
export interface VoteResult {
  newApprove: number;
  newFlag: number;
  newScore: number;
  newStatus: KnowledgeStatus;
}

export async function castElderVote(
  entryId: string,
  type: "approve" | "flag",
  localApproves: number,
  localFlags: number,
  localTrust: number,
  localStatus: KnowledgeStatus,
): Promise<VoteResult> {
  const supabase = getSupabaseBrowserClient();

  // Attempt to hit the actual database table
  // Fixed: was silently ignoring errors from .single(); now throws on error.
  const { data, error: fetchError } = await supabase
    .from('knowledge_vault')
    .select('elder_approve, elder_flag, trust_score')
    .eq('id', entryId)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Failed to fetch current vote state from Supabase: ${fetchError.message}`);
  }

  let newApprove: number;
  let newFlag: number;

  if (data) {
    newApprove = type === 'approve' ? data.elder_approve + 1 : data.elder_approve;
    newFlag = type === 'flag' ? data.elder_flag + 1 : data.elder_flag;
  } else {
    newApprove = type === 'approve' ? localApproves + 1 : localApproves;
    newFlag = type === 'flag' ? localFlags + 1 : localFlags;
  }

  // Re-calculate trust score slightly (just +5 for approve, -15 for flag for demo)
  const newScore = type === 'approve'
    ? Math.min(100, localTrust + 5)
    : Math.max(0, localTrust - 15);

  let newStatus: KnowledgeStatus = localStatus;
  if (newScore >= 80 && newApprove >= 2) {
    newStatus = 'elder_verified';
  } else if (newScore < 40) {
    newStatus = 'rejected';
  }

  const { error: updateError } = await supabase
    .from('knowledge_vault')
    .update({
      elder_approve: newApprove,
      elder_flag: newFlag,
      trust_score: newScore,
      status: newStatus
    })
    .eq('id', entryId);

  if (updateError) {
    throw new Error(`Failed to save vote to Supabase: ${updateError.message}`);
  }

  return { newApprove, newFlag, newScore, newStatus };
}
