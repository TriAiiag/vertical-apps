// ============================================================================
// 🔐 SECURITY FIX (A-3 — P0-ID red-team bypass): together-client.ts
// ============================================================================
//
// WHAT WAS HERE BEFORE
//   This file exported three Together-.AI-hosted model fetchers:
//     - directDeepSeekFetch  → deepseek-ai/DeepSeek-R1 (-Distill-Llama-70B)
//     - directQwenFetch      → Qwen/Qwen2.5-72B-Instruct-Turbo
//     - directZenFetch       → hanzo-ai/zen-12b-instruct
//
// WHY THEY WERE REMOVED
//   All three routes shipped farmer PII (name, phone, GPS, financials,
//   Aadhaar / PAN where present in voice transcripts or chat history) to
//   Chinese AI providers, in violation of:
//     - DPDP Act 2023, Section 12 (cross-border sensitive data transfer)
//     - Aadhaar Act 2016, Section 29 (no foreign disclosure of Aadhaar)
//     - IT Act 2000, Section 43A (reasonable security practices)
//     - National security posture: foreign adversary access to rural
//       farmer intelligence.
//
// WHAT IS LEFT IN THIS FILE
//   Nothing. The file is intentionally a comment-only stub.
// ============================================================================

// File intentionally has no runtime exports. See header comment above.
export {};
