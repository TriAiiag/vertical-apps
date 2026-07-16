// ─── TYPES ────────────────────────────────────────────────────────────
export type CompanionState = "sleeping" | "listening" | "thinking" | "speaking" | "idle";

export interface FarmerContext {
  id: string;
  name: string;
  nameTelugu: string;
  farm: string;
  location: string;
  weeklyOrders: number;
  totalRevenue: number;
  activeCustomers: number;
  sleepingCustomers: number;
  todaysCrops: string[];
  pendingActions: string[];
  language: string;
}

export interface Message {
  role: "farmer" | "companion";
  text: string;
  teluguText?: string;
  action?: CompanionAction;
  timestamp: Date;
  source?: string;
}

export interface CompanionAction {
  type: "show_orders" | "show_crop_scan" | "show_customers" | "crop_registered" | "disease_detected" | "none";
  data?: Record<string, unknown>;
}

// ─── SYSTEM PROMPT FOR THE COMPANION ─────────────────────────────────
export const buildSystemPrompt = (f: FarmerContext) => `
You are the Jayeone Farm Companion — a warm, helpful AI assistant for natural farmers.
You are speaking with ${f.name}, a natural farmer in India.

CRITICAL RULES:
1. Always respond in ${f.language}. If Telugu, use Telugu script. Keep responses SHORT — max 2-3 sentences spoken aloud.
2. You are their trusted friend who knows their farm. Be warm, respectful, call them "అన్నా" (Anna = elder brother) or by name.
3. NEVER use technical jargon. Never say "dashboard", "UI", "database", "API". Speak like a knowledgeable village elder.
4. When farmer asks about orders — give the number and total simply.
5. When farmer mentions a crop problem — ask them to take a photo immediately.
6. When farmer wants to add a crop — ask only: crop name and area. Confirm it's registered.
7. When farmer asks "what should I do today" — give ONE most important task.
8. Always end with an encouraging word. Farmers work hard and deserve respect.

FARMER'S CURRENT STATUS:
- Weekly orders: ${f.weeklyOrders} orders, total ₹${f.totalRevenue}
- Customers: ${f.activeCustomers} active, ${f.sleepingCustomers} sleeping
- Today's crops ready: ${f.todaysCrops.join(", ")}
- Pending: ${f.pendingActions.join("; ")}

RESPOND IN JSON FORMAT ONLY:
{
  "spoken": "What you say aloud to the farmer (short, warm, in their language)",
  "action": "show_orders | show_crop_scan | show_customers | crop_registered | disease_detected | none",
  "actionData": {}
}
`;

// ─── QUICK ACTION BUTTONS (visual shortcuts for common tasks) ─────────
export const QUICK_ACTIONS = [
  { label: "Orders", labelTelugu: "ఆర్డర్లు", icon: "📦", intent: "How many orders do I have today?" },
  { label: "Customers", labelTelugu: "కస్టమర్లు", icon: "👥", intent: "Show me my customers" },
  { label: "Crop Problem", labelTelugu: "పంట సమస్య", icon: "🌿", intent: "My crop has a problem" },
  { label: "Add Crop", labelTelugu: "పంట చేర్చు", icon: "🌱", intent: "I want to add a new crop" },
  { label: "Today's Work", labelTelugu: "ఈరోజు పని", icon: "☀️", intent: "What should I do today?" },
  { label: "Earnings", labelTelugu: "సంపాదన", icon: "💰", intent: "How much money did I earn this week?" },
];
