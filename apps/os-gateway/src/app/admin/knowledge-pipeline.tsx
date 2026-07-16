"use client";

// ═══════════════════════════════════════════════════════════════════
// JAYEONE OS — LIVING KNOWLEDGE BASE
// 5-Layer judgment pipeline — collects like Google, judges like an
// elder council, learns from every farmer outcome
//
// Layer 0: Collection — any source, any language, any format
// Layer 1: Chemical Filter — hard reject synthetics
// Layer 2: Climate Compatibility — right remedy, right soil/weather
// Layer 3: Biological Plausibility — AI scientist validates mechanism
// Layer 4: Field Verification — real farmer outcomes, statistical trust
// Layer 5: Elder Council — high-trust farmer community moderation
// ═══════════════════════════════════════════════════════════════════

// Re-export sub-components so existing importers keep working
export { KnowledgeSubmissionForm } from "./_components/KnowledgeSubmissionForm";
export { KnowledgeCard } from "./_components/KnowledgeCard";

// Re-export types and utilities for downstream consumers
export type {
  LayerStatus,
  KnowledgeStatus,
  KnowledgeEntry,
  LayerResult,
  FieldOutcome,
} from "./_utils/knowledge-pipeline.utils";

export {
  CHEMICAL_KEYWORDS,
  CLIMATE_ZONES,
  LAYER_CONFIG,
  runLayer1,
  runLayer2,
} from "./_utils/knowledge-pipeline.utils";

export { calculateTrustScore } from "./_hooks/useKnowledgeIngestion";
export { runLayer3, syncEntryToSupabase, castElderVote } from "./_services/knowledge-pipeline.service";
