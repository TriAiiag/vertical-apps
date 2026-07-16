/**
 * Jayeon OS — Utility Functions
 * Drop into: apps/JayeoneOS-Native/lib/utils.ts
 */

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * cn — Tailwind class merge helper.
 * Usage: cn("px-2", condition && "bg-emerald", otherClass)
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * formatINR — Format a number as Indian Rupee string.
 * Example: 3450 → "₹ 3,450"
 */
export function formatINR(amount: number): string {
  return `₹ ${new Intl.NumberFormat("en-IN").format(amount)}`;
}

/**
 * formatINRCompact — Compact INR for large numbers.
 * Example: 100000 → "₹ 1L", 10000000 → "₹ 1Cr"
 */
export function formatINRCompact(amount: number): string {
  if (amount >= 10000000) return `₹ ${(amount / 10000000).toFixed(2)} Cr`;
  if (amount >= 100000) return `₹ ${(amount / 100000).toFixed(2)} L`;
  if (amount >= 1000) return `₹ ${(amount / 1000).toFixed(1)}k`;
  return formatINR(amount);
}

/**
 * maskPhone — Mask a phone number for display.
 * Example: "9876543210" → "98••••••10"
 */
export function maskPhone(phone: string): string {
  if (phone.length < 4) return phone;
  return `${phone.slice(0, 2)}••••••${phone.slice(-2)}`;
}

/**
 * maskAccountNumber — Mask a bank account number.
 * Example: "12345678901234" → "••••••••••••34"
 */
export function maskAccountNumber(account: string): string {
  if (account.length < 4) return account;
  return `••••••••••••${account.slice(-4)}`;
}

/**
 * relativeTime — Human-readable relative time.
 * Example: "2 hrs ago", "just now", "3 days ago"
 */
export function relativeTime(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(diff / 60000);
  const hrs = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (hrs < 24) return `${hrs} hrs ago`;
  if (days < 7) return `${days} days ago`;
  return new Date(isoDate).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

/**
 * severityColor — Tailwind classes for a severity level.
 */
export function severityColor(
  severity: "low" | "medium" | "high" | "critical"
): { bg: string; text: string; border: string } {
  switch (severity) {
    case "low":
      return {
        bg: "bg-amber-light",
        text: "text-amber-dark",
        border: "border-amber",
      };
    case "medium":
      return {
        bg: "bg-amber-light",
        text: "text-amber-dark",
        border: "border-amber",
      };
    case "high":
      return {
        bg: "bg-alert-redLight",
        text: "text-alert-red",
        border: "border-alert-red",
      };
    case "critical":
      return {
        bg: "bg-alert-red text-white",
        text: "text-white",
        border: "border-alert-red",
      };
  }
}

/**
 * weatherIcon — Emoji for a forecast icon type.
 */
export function weatherIcon(
  icon: "sun" | "cloud" | "rain" | "storm"
): string {
  switch (icon) {
    case "sun":
      return "☀️";
    case "cloud":
      return "⛅";
    case "rain":
      return "🌧️";
    case "storm":
      return "⛈️";
  }
}

/**
 * cropEmoji — Emoji for a crop name.
 */
export function cropEmoji(crop: string): string {
  const map: Record<string, string> = {
    tomato: "🍅",
    tomatoes: "🍅",
    "red gram": "🌱",
    "red gram (pigeon pea)": "🌱",
    chilli: "🌶️",
    turmeric: "🟡",
    "yerra ponnaganti": "🥬",
    sirraku: "🌿",
    paddy: "🌾",
    onion: "🧅",
  };
  return map[crop.toLowerCase()] ?? "🌱";
}

/**
 * formatVectorClock — For offline-queue display.
 */
export function formatVectorClock(
  vc: Record<string, number>
): string {
  return Object.entries(vc)
    .map(([k, v]) => `${k.slice(0, 4)}:${v}`)
    .join(", ");
}
