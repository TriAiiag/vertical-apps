/**
 * Jayeon OS â€” Mock Data (synthetic demo persona)
 * Drop into: apps/JayeoneOS-Native/lib/mock-data.ts
 *
 * Demo data for the Demo Organic Cluster
 * Used by all screens in the prototype/development phase.
 */

import type {
  ChaupalPost,
  Cluster,
  Farmer,
  ForecastDay,
  FungalRiskAdvisory,
  LedgerEntry,
  MandalAlert,
  MandiRate,
  Medal,
  OfflineEvent,
  Order,
  Payout,
  Plot,
  Remedy,
  Scan,
} from "./types";

// â”€â”€â”€ Cluster â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const anantapurCluster: Cluster = {
  id: "cluster_anantapur",
  name: "Anantapur Organic",
  state: "Andhra Pradesh",
  languageDefault: "te",
  youtubeChannelId: "UC_anantapur_organic",
  escrowAccountId: "nodal_sbi_anantapur_001",
  weatherPolygon: {
    type: "Polygon",
    coordinates: [
      [
        [77.5, 14.6],
        [77.6, 14.6],
        [77.6, 14.7],
        [77.5, 14.7],
        [77.5, 14.6],
      ],
    ],
  },
  createdAt: "2024-06-01T00:00:00Z",
};

// â”€â”€â”€ Farmer (synthetic demo persona) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const subbaRao: Farmer = {
  id: "farmer_demo_001",
  clusterId: "cluster_anantapur",
  phone: "9000000000",
  name: "Demo Farmer",
  languagePref: "te",
  kycStatus: "verified",
  upiId: "farmer.example@upi",
  bankAccountId: "acct_demo_0000",
  bankAccountLockedAt: "2025-03-15T10:30:00Z",
  privacyMode: "anonymized",
  verifiedSeasonsCount: 6,
  medals: [
    {
      id: "medal_1",
      tier: "gold",
      name: "Gold Master Innovator",
      icon: "ðŸ¥‡",
      earnedAt: "2024-11-01T00:00:00Z",
    },
    {
      id: "medal_2",
      tier: "silver",
      name: "Zero-Residue Champion",
      icon: "ðŸ†",
      earnedAt: "2024-11-01T00:00:00Z",
    },
    {
      id: "medal_3",
      tier: "bronze",
      name: "Cluster Mentor",
      icon: "â­",
      earnedAt: "2023-06-01T00:00:00Z",
    },
  ] as Medal[],
  createdAt: "2023-04-10T00:00:00Z",
};

// â”€â”€â”€ Plots â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const subbaRaoPlots: Plot[] = [
  {
    id: "plot_1",
    farmerId: "farmer_demo_001",
    clusterId: "cluster_anantapur",
    crop: "Tomatoes",
    sowingDate: "2026-05-30",
    currentStage: "harvest-ready",
    geofence: anantapurCluster.weatherPolygon,
    dayMode: "harvest",
    grade: "A",
  },
  {
    id: "plot_2",
    farmerId: "farmer_demo_001",
    clusterId: "cluster_anantapur",
    crop: "Yerra Ponnaganti",
    sowingDate: "2026-06-25",
    currentStage: "vegetative",
    geofence: anantapurCluster.weatherPolygon,
    dayMode: "prep",
  },
];

// ─── Weather Forecast (demo cluster polygon) ────────────────────────────────
export const demoClusterForecast: ForecastDay[] = [
  {
    date: "2026-07-12",
    dayLabel: "Today",
    icon: "cloud",
    tempC: 28,
    humidityPct: 65,
    isRiskDay: false,
  },
  {
    date: "2026-07-13",
    dayLabel: "Wed",
    icon: "rain",
    tempC: 24,
    humidityPct: 88,
    isRiskDay: false,
  },
  {
    date: "2026-07-14",
    dayLabel: "Thu",
    icon: "rain",
    tempC: 23,
    humidityPct: 90,
    isRiskDay: true,
  },
  {
    date: "2026-07-15",
    dayLabel: "Fri",
    icon: "sun",
    tempC: 29,
    humidityPct: 60,
    isRiskDay: false,
  },
  {
    date: "2026-07-16",
    dayLabel: "Sat",
    icon: "sun",
    tempC: 31,
    humidityPct: 55,
    isRiskDay: false,
  },
];

// â”€â”€â”€ Fungal Risk Advisory â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const earlyBlightRisk: FungalRiskAdvisory = {
  id: "risk_1",
  clusterId: "cluster_anantapur",
  crop: "Tomatoes",
  riskScore: 78,
  riskLevel: "high",
  triggerDate: "2026-07-14",
  reason: "90% Humidity + Rain creates ideal conditions for Early Blight.",
  recommendedAction:
    "Prepare & spray preventive Agnihastra formulation by Wednesday 5 PM.",
  remedyId: "remedy_agnihastra",
};

// â”€â”€â”€ Mandi Rates â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const liveMandiRates: MandiRate[] = [
  {
    id: "rate_1",
    clusterId: "cluster_anantapur",
    crop: "Tomatoes",
    pricePerKg: 42,
    deltaVsMandi: 4,
    source: "jayeon",
    recordedAt: "2026-07-12T06:00:00Z",
  },
  {
    id: "rate_2",
    clusterId: "cluster_anantapur",
    crop: "Red Gram",
    pricePerKg: 85,
    deltaVsMandi: 0,
    source: "agmarknet",
    recordedAt: "2026-07-12T06:00:00Z",
  },
];

// â”€â”€â”€ Remedies (with PubChem CIDs) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const neemEmulsionRemedy: Remedy = {
  id: "remedy_neem_emulsion",
  crop: "Tomatoes",
  disease: "Early Blight Fungus",
  activeCompound: "Azadirachtin",
  pubchemCid: 5281303,
  formulation: "Neem Soap-Nut Emulsion",
  dosage: "5 ml per liter of water",
  spraySafety: {
    safeDoseMax: "10 ml/L",
    phytotoxicAbove: "15 ml/L",
    notes: "Spray at dusk. Repeat after 7 days if symptoms persist.",
  },
};

export const agnihastraRemedy: Remedy = {
  id: "remedy_agnihastra",
  crop: "Tomatoes",
  disease: "Early Blight (preventive)",
  activeCompound: "Allicin + Capsaicin",
  pubchemCid: 11145,
  formulation: "Agnihastra (Garlic + Green Chili extract)",
  dosage: "3 ml per liter of water",
  fermentationHours: 48,
  spraySafety: {
    safeDoseMax: "5 ml/L",
    phytotoxicAbove: "8 ml/L",
    notes: "Ferment 48 hours before spraying. Do not mix with neem oil.",
  },
};

// â”€â”€â”€ Ledger Entries (True P&L) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const subbaRaoLedger: LedgerEntry[] = [
  {
    id: "le_1",
    farmerId: "farmer_demo_001",
    clusterId: "cluster_anantapur",
    type: "revenue",
    amount: 24500,
    description: "Tomato harvest â€” Plot 1 (Grade A, 580 kg)",
    plotId: "plot_1",
    createdAt: "2026-07-10T08:00:00Z",
  },
  {
    id: "le_2",
    farmerId: "farmer_demo_001",
    clusterId: "cluster_anantapur",
    type: "labor",
    amount: 4500,
    description: "6 workers Ã— 3 days",
    plotId: "plot_1",
    createdAt: "2026-07-10T18:00:00Z",
  },
  {
    id: "le_3",
    farmerId: "farmer_demo_001",
    clusterId: "cluster_anantapur",
    type: "fuel",
    amount: 1800,
    description: "Tractor + transport to mandi (monthly)",
    createdAt: "2026-07-05T00:00:00Z",
  },
  {
    id: "le_4",
    farmerId: "farmer_demo_001",
    clusterId: "cluster_anantapur",
    type: "input",
    amount: 1200,
    description: "Neem oil + bio-spray (cluster organic inputs)",
    createdAt: "2026-07-01T00:00:00Z",
  },
];

// â”€â”€â”€ Orders (Pickup List) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const todayOrders: Order[] = [
  {
    id: "order_1",
    farmerId: "farmer_demo_001",
    clusterId: "cluster_anantapur",
    crop: "Tomatoes",
    qtyKg: 45,
    destination: "jayeon_store",
    status: "pending",
    pickupDeadline: "2026-07-12T16:00:00Z",
    createdAt: "2026-07-12T06:00:00Z",
  },
  {
    id: "order_2",
    farmerId: "farmer_demo_001",
    clusterId: "cluster_anantapur",
    crop: "Red Gram",
    qtyKg: 20,
    destination: "city_market",
    status: "pending",
    pickupDeadline: "2026-07-12T16:00:00Z",
    createdAt: "2026-07-12T06:00:00Z",
  },
];

// â”€â”€â”€ Payouts â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const recentPayouts: Payout[] = [
  {
    id: "payout_1",
    farmerId: "farmer_demo_001",
    orderId: "order_0",
    amount: 14000,
    type: "instant_upi",
    status: "success",
    utr: "UTR123456789",
    createdAt: "2026-07-11T18:00:00Z",
  },
  {
    id: "payout_2",
    farmerId: "farmer_demo_001",
    orderId: "order_1",
    amount: 4200,
    type: "escrow_release",
    status: "held",
    createdAt: "2026-07-12T06:00:00Z",
  },
];

// â”€â”€â”€ Chaupal Posts â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const chaupalPosts: ChaupalPost[] = [
  {
    id: "post_1",
    clusterId: "cluster_anantapur",
    farmerId: "farmer_402",
    farmerAnonId: "Farmer #402",
    crop: "Tomatoes",
    issue: "Leaf curl on lower tomato branches, spreading fast.",
    remedy:
      "Used Agnihastra (Garlic + Green Chili extract) â€” stopped in 3 days.",
    upvotes: 24,
    commentCount: 7,
    labCheckStatus: "none",
    createdAt: "2026-07-12T07:30:00Z",
  },
  {
    id: "post_2",
    clusterId: "cluster_anantapur",
    farmerId: "farmer_587",
    farmerAnonId: "Farmer #587",
    crop: "Red Gram",
    issue: "Red gram pod borer â€” anyone tried neem oil + urad flour mix?",
    remedy:
      "5ml neem + 10g urad flour per liter. Worked in 5 days, no regrowth.",
    upvotes: 18,
    commentCount: 3,
    labCheckStatus: "none",
    createdAt: "2026-07-12T03:30:00Z",
  },
];

// â”€â”€â”€ Mandal Alert â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const aphidAlert: MandalAlert = {
  id: "alert_1",
  clusterId: "cluster_anantapur",
  mandal: "Demo Mandal",
  severity: "high",
  crop: "Tomatoes",
  issue: "aphids",
  affectedFarmersCount: 3,
  createdAt: "2026-07-12T05:00:00Z",
};

// â”€â”€â”€ Offline Queue (events) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const offlineQueue: OfflineEvent[] = [
  {
    id: "evt_1",
    farmerId: "farmer_demo_001",
    deviceId: "dev_ravi_01",
    eventType: "LOG_YIELD",
    payload: { crop: "Yerra Ponnaganti", bunches: 45 },
    vectorClock: { dev_ravi_01: 12 },
    createdAt: "2026-07-12T08:30:00Z",
  },
  {
    id: "evt_2",
    farmerId: "farmer_demo_001",
    deviceId: "dev_kumar_02",
    eventType: "CAPTURE",
    payload: { diagnosis: "Early Blight", plotId: "plot_1" },
    vectorClock: { dev_kumar_02: 7 },
    createdAt: "2026-07-12T09:15:00Z",
  },
  {
    id: "evt_3",
    farmerId: "farmer_demo_001",
    deviceId: "dev_ravi_01",
    eventType: "SOW",
    payload: { crop: "Sirraku", block: "C", beds: 2 },
    vectorClock: { dev_ravi_01: 13 },
    createdAt: "2026-07-12T10:00:00Z",
  },
];

// â”€â”€â”€ Recent Scan â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const latestScan: Scan = {
  id: "scan_1",
  farmerId: "farmer_demo_001",
  plotId: "plot_1",
  imageUrls: ["/scans/top.jpg", "/scans/underside.jpg", "/scans/stem.jpg"],
  diagnosis: "Early Blight Fungus",
  confidence: 0.87,
  remedyId: "remedy_neem_emulsion",
  createdAt: "2026-07-12T09:44:00Z",
};

