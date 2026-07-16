/**
 * Jayeon OS — Core TypeScript Types
 * Drop into: apps/JayeoneOS-Native/lib/types.ts
 *
 * These types model every entity in the spec: Cluster, Farmer, Plot, Scan,
 * Remedy, LedgerEntry, Order, Payout, ChaupalPost, OfflineEvent.
 */

// ─── Enums ────────────────────────────────────────────────────────
export type Language =
  | "te" // Telugu
  | "hi" // Hindi
  | "kn" // Kannada
  | "ta" // Tamil
  | "mr" // Marathi
  | "gu" // Gujarati
  | "pa" // Punjabi
  | "bn"; // Bengali

export type CropStage =
  | "sowing"
  | "seedling"
  | "vegetative"
  | "flowering"
  | "fruiting"
  | "harvest-ready"
  | "harvested";

export type DayMode = "harvest" | "prep";

export type PrivacyMode = "anonymized" | "public";

export type KycStatus = "pending" | "verified" | "rejected";

export type OrderStatus =
  | "pending"
  | "packed"
  | "picked_up"
  | "delivered"
  | "released"
  | "disputed";

export type PayoutType = "instant_upi" | "escrow_release" | "neft" | "imps";

export type PayoutStatus = "pending" | "success" | "failed" | "held";

export type Severity = "low" | "medium" | "high" | "critical";

export type ParcelDestination =
  | "jayeon_store"
  | "city_market"
  | "local_vendors"
  | "export_batch";

export type MedalTier = "gold" | "silver" | "bronze";

export type OfflineEventType =
  | "LOG_YIELD"
  | "CAPTURE"
  | "SOW"
  | "MARK_PACKED"
  | "TREATMENT_LOG";

// ─── Core Entities ────────────────────────────────────────────────
export interface Cluster {
  id: string;
  name: string;
  state: string;
  languageDefault: Language;
  youtubeChannelId?: string;
  escrowAccountId?: string;
  weatherPolygon: GeoPolygon;
  createdAt: string;
}

export interface GeoPolygon {
  type: "Polygon";
  coordinates: number[][][]; // GeoJSON-style
}

export interface Farmer {
  id: string;
  clusterId: string;
  phone: string;
  name: string;
  languagePref: Language;
  kycStatus: KycStatus;
  upiId?: string;
  bankAccountId?: string;
  bankAccountLockedAt?: string;
  privacyMode: PrivacyMode;
  verifiedSeasonsCount: number;
  medals: Medal[];
  createdAt: string;
}

export interface Plot {
  id: string;
  farmerId: string;
  clusterId: string;
  crop: string;
  sowingDate: string;
  currentStage: CropStage;
  geofence: GeoPolygon;
  dayMode: DayMode;
  grade?: "A" | "B" | "C";
}

export interface Scan {
  id: string;
  farmerId: string;
  plotId: string;
  imageUrls: string[]; // 3 images: top, underside, stem
  diagnosis?: string;
  confidence?: number;
  remedyId?: string;
  createdAt: string;
  queuedAt?: string; // present if offline-queued
  syncedAt?: string;
}

export interface Remedy {
  id: string;
  crop: string;
  disease: string;
  activeCompound: string;
  pubchemCid: number;
  formulation: string;
  dosage: string; // e.g. "5ml per liter"
  spraySafety: {
    safeDoseMax: string;
    phytotoxicAbove: string;
    notes: string;
  };
  fermentationHours?: number; // 48 for Agnihastra, undefined for instant
}

export interface LedgerEntry {
  id: string;
  farmerId: string;
  clusterId: string;
  type: "revenue" | "labor" | "fuel" | "input";
  amount: number; // INR
  description: string;
  plotId?: string;
  harvestId?: string;
  createdAt: string;
}

export interface Order {
  id: string;
  farmerId: string;
  clusterId: string;
  crop: string;
  qtyKg: number;
  destination: ParcelDestination;
  status: OrderStatus;
  pickupDeadline: string;
  escrowReleaseAt?: string;
  createdAt: string;
}

export interface Payout {
  id: string;
  farmerId: string;
  orderId?: string;
  amount: number;
  type: PayoutType;
  status: PayoutStatus;
  utr?: string; // Unique Transaction Reference
  createdAt: string;
}

export interface ChaupalPost {
  id: string;
  clusterId: string;
  farmerId: string; // anonymized at query time
  farmerAnonId: string; // "Farmer #402"
  crop: string;
  issue: string;
  remedy: string;
  upvotes: number;
  commentCount: number;
  labCheckStatus: "none" | "submitted" | "verified" | "rejected";
  createdAt: string;
}

export interface MandalAlert {
  id: string;
  clusterId: string;
  mandal: string;
  severity: Severity;
  crop: string;
  issue: string;
  affectedFarmersCount: number;
  createdAt: string;
}

export interface OfflineEvent {
  id: string;
  farmerId: string;
  deviceId: string;
  eventType: OfflineEventType;
  payload: Record<string, unknown>;
  vectorClock: Record<string, number>; // { deviceId: counter }
  syncedAt?: string;
  createdAt: string;
}

export interface Medal {
  id: string;
  tier: MedalTier;
  name: string;
  icon: string;
  earnedAt: string;
}

// ─── Weather & Forecasts ──────────────────────────────────────────
export interface ForecastDay {
  date: string;
  dayLabel: string;
  icon: "sun" | "cloud" | "rain" | "storm";
  tempC: number;
  humidityPct: number;
  isRiskDay: boolean;
}

export interface FungalRiskAdvisory {
  id: string;
  clusterId: string;
  crop: string;
  riskScore: number; // 0-100
  riskLevel: Severity;
  triggerDate: string;
  reason: string;
  recommendedAction: string;
  remedyId: string;
}

// ─── Mandi Rates ──────────────────────────────────────────────────
export interface MandiRate {
  id: string;
  clusterId: string;
  crop: string;
  pricePerKg: number;
  deltaVsMandi: number; // +4 means ₹4 above mandi
  source: "agmarknet" | "enam" | "jayeon";
  recordedAt: string;
}

// ─── UI Helper Types ──────────────────────────────────────────────
export type TabKey =
  | "home"
  | "mausam"
  | "camera"
  | "chaupal"
  | "khatabook"
  | "profile";

export interface NavItem {
  key: TabKey;
  icon: string;
  label: string;
  labelTelugu?: string;
  isHero?: boolean; // for the camera button
}

export interface BilingualText {
  telugu: string;
  english: string;
}
