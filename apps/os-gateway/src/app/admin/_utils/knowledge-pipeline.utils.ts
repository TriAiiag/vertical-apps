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

import {
  XCircle, Thermometer, FlaskConical, Leaf, Users,
} from "lucide-react";

// ── TYPES ──────────────────────────────────────────────────────────

export type LayerStatus = "pass" | "fail" | "pending" | "skip";
export type KnowledgeStatus = "ingesting" | "rejected" | "provisional" | "verified" | "elder_verified";

export interface KnowledgeEntry {
  id: string;
  topic: string;
  raw_text: string;
  source_type: "farmer_proven" | "ancient_text" | "youtube" | "research_paper" | "whatsapp_forward" | "other";
  source_name: string;
  language: string;
  crop?: string;
  disease?: string;
  climate_zone?: string;
  soil_type?: string;
  submitted_by: string;
  submitted_at: Date;
  layers: LayerResult[];
  status: KnowledgeStatus;
  field_outcomes: FieldOutcome[];
  trust_score: number;
  elder_votes: { approve: number; flag: number };
}

export interface LayerResult {
  layer: 0 | 1 | 2 | 3 | 4 | 5;
  status: LayerStatus;
  score: number;        // 0-100
  reasoning: string;
  checked_at?: Date;
}

export interface FieldOutcome {
  farmer_id: string;
  farm_location: string;
  tried_at: Date;
  result: "better" | "same" | "worse" | "not_tried";
  days_observed: number;
  note?: string;
}

// ── CHEMICAL KEYWORDS (Layer 1 — instant reject list) ──────────────
export const CHEMICAL_KEYWORDS = [
  "imidacloprid", "chlorpyrifos", "glyphosate", "roundup", "urea",
  "dap fertilizer", "synthetic pesticide", "chemical spray", "npk",
  "endosulfan", "monocrotophos", "carbofuran", "paraquat", "atrazine",
  "2,4-d", "methyl parathion", "phorate", "aldicarb", "lindane",
  "DDT", "malathion", "cypermethrin", "lambda-cyhalothrin",
  // Add more as discovered from submitted entries
];

// ── CLIMATE ZONES ───────────────────────────────────────────────────
export const CLIMATE_ZONES = [
  { id: "ap_black_cotton",    label: "AP — Black Cotton Soil",     coords: { lat: 15.9, lng: 79.7 } },
  { id: "karnataka_red",      label: "Karnataka — Red Laterite",   coords: { lat: 13.1, lng: 77.6 } },
  { id: "kerala_coastal",     label: "Kerala — Coastal Humid",     coords: { lat: 10.5, lng: 76.2 } },
  { id: "punjab_alluvial",    label: "Punjab — Alluvial Plains",   coords: { lat: 30.9, lng: 75.8 } },
  { id: "kenya_highlands",    label: "Kenya — Highland Red",       coords: { lat: -0.3, lng: 36.8 } },
  { id: "indonesia_volcanic", label: "Indonesia — Volcanic Loam",  coords: { lat: -7.6, lng: 110.2 } },
];

// ── LAYER CONFIGS (UI display) ──────────────────────────────────────
export const LAYER_CONFIG = [
  {
    layer: 1,
    name: "Chemical Filter",
    icon: XCircle,
    color: "red",
    description: "Any synthetic chemical → instant reject. Never reaches a farmer."
  },
  {
    layer: 2,
    name: "Climate Compatibility",
    icon: Thermometer,
    color: "blue",
    description: "Does this remedy work in this specific soil and climate?"
  },
  {
    layer: 3,
    name: "Biological Plausibility",
    icon: FlaskConical,
    color: "violet",
    description: "AI scientist validates the biological mechanism of action."
  },
  {
    layer: 4,
    name: "Field Verification",
    icon: Leaf,
    color: "emerald",
    description: "Real farmer outcomes — tried, observed, logged."
  },
  {
    layer: 5,
    name: "Elder Council",
    icon: Users,
    color: "amber",
    description: "High-trust farmers in the network can approve or flag."
  },
];

// ── LAYER 1: Chemical filter — runs locally, instant ───────────────
export function runLayer1(text: string): LayerResult {
  const lower = text.toLowerCase();
  const found = CHEMICAL_KEYWORDS.filter(kw => lower.includes(kw.toLowerCase()));
  return {
    layer: 1,
    status: found.length === 0 ? "pass" : "fail",
    score: found.length === 0 ? 100 : 0,
    reasoning: found.length === 0
      ? "No synthetic chemicals detected. Entry may proceed."
      : `Chemical keywords found: ${found.join(", ")}. Entry rejected — Jayeone OS recommends only natural methods.`,
    checked_at: new Date(),
  };
}

// ── LAYER 2: Climate compatibility — logic-based ────────────────────
export function runLayer2(text: string, targetClimate: string): LayerResult {
  // Remedies that only work in specific conditions
  const coldOnlyTerms = ["frost", "below 10°C", "winter", "snow"];
  const tropicalRequired = ["monsoon", "90% humidity", "rainforest"];

  const lower = text.toLowerCase();
  const isColdOnly = coldOnlyTerms.some(t => lower.includes(t));
  const tropicalTarget = targetClimate.includes("ap") || targetClimate.includes("kerala") || targetClimate.includes("kenya");

  if (isColdOnly && tropicalTarget) {
    return {
      layer: 2, status: "fail", score: 20,
      reasoning: "This remedy requires cold temperatures. It is not compatible with tropical farming conditions in your region.",
      checked_at: new Date(),
    };
  }

  return {
    layer: 2, status: "pass", score: 85,
    reasoning: `Remedy appears climatically compatible with ${targetClimate}. No conflicting temperature or humidity requirements found.`,
    checked_at: new Date(),
  };
}
