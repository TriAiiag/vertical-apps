/**
 * JAYEONE OS — LANGUAGE UTILS
 * Maps Whisper ISO-639-1 codes (2-letter) to Jayeone BCP-47 / Display names.
 */

// Bayer Tiered Language System
// Tier 1: Fully Verified (UI + AI + Safety Messages + Local Wisdom)
// Tier 2: AI-Only (AI voice works, but UI stays in Tier 1 / English)
export const LANGUAGE_TIERS = {
  TIER_1: ['te', 'hi', 'en'], // Telugu, Hindi, English
  TIER_2: ['kn', 'ta', 'ml', 'mr', 'gu', 'pa', 'bn', 'ur', 'sw', 'am', 'ha', 'yo', 'ar', 'es', 'pt', 'vi', 'th', 'id', 'ms'],
};

export const ISO_TO_BCP47: Record<string, string> = {
  te: "te-IN", // Telugu
  hi: "hi-IN", // Hindi
  kn: "kn-IN", // Kannada
  ta: "ta-IN", // Tamil
  ml: "ml-IN", // Malayalam
  mr: "mr-IN", // Marathi
  gu: "gu-IN", // Gujarati
  pa: "pa-IN", // Punjabi
  bn: "bn-BD", // Bengali
  ur: "ur-PK", // Urdu
  sw: "sw-KE", // Swahili
  am: "am-ET", // Amharic
  ha: "ha-NG", // Hausa
  yo: "yo-NG", // Yoruba
  ar: "ar-EG", // Arabic (Egypt)
  es: "es-MX", // Spanish (Mexico)
  pt: "pt-BR", // Portuguese (Brazil)
  vi: "vi-VN", // Vietnamese
  th: "th-TH", // Thai
  id: "id-ID", // Indonesian
  ms: "ms-MY", // Malay
  en: "en-US", // English
};

/**
 * Returns a display name for a given ISO code if supported.
 */
export function getDisplayNameFromISO(iso: string): string {
  const bcp47 = ISO_TO_BCP47[iso] || ISO_TO_BCP47['en'];
  
  const names: Record<string, string> = {
    "te-IN": "Telugu",
    "hi-IN": "Hindi",
    "kn-IN": "Kannada",
    "ta-IN": "Tamil",
    "ml-IN": "Malayalam",
    "mr-IN": "Marathi",
    "gu-IN": "Gujarati",
    "pa-IN": "Punjabi",
    "bn-BD": "Bengali",
    "ur-PK": "Urdu",
    "sw-KE": "Swahili",
    "en-US": "English",
  };

  return names[bcp47] || "English";
}

/**
 * Returns whether a language is Tier 1 (Fully Verified).
 * Used to determine if safety messages can be shown exclusively in this language.
 */
export function isVerifiedLanguage(iso: string): boolean {
  return LANGUAGE_TIERS.TIER_1.includes(iso);
}
