### TURN — RURAL-USER ADVOCATE · Kimi-family · instance: in-context-fallback (subagent quota-blocked — separation degraded per protocol §4) · ROUND 1/3 · 2026-09-14

**Target claims:** C-3, C-5, C-6; deliverables D-2, D-3, D-5; tripwire T-5
**Verdicts:** C-3=PASS (under-scoped) · D-2=INCOMPLETE (font bundling missing) · D-3/D-5 sequencing=FAIL (research must precede) · T-5=FAIL (uncosted, see skeptic) · contrast/touch floors=PASS-withdrawn-non-blocking

## Evidence (files I read this session)

| Reality | Evidence |
|---|---|
| Telugu i18n today = shell strings only, 167-line file | `apps/JayeoneOS-Native/src/i18n/index.ts:6` (`teluguShellStrings`), file total 167 lines |
| `--font-telugu` declared but font **never bundled or loaded** — no fontsource import, no Google Fonts link found | `apps/JayeoneOS-Native/src/index.css:30` is the only hit for "Noto Sans Telugu" in index.html/main.tsx/index.css |
| Speech recognition exists but Telugu on-device ASR quality in noisy farm environments is unvalidated | `apps/JayeoneOS-Native/package.json` (`@capacitor-community/speech-recognition`); no ASR accuracy/e2e evidence anywhere in repo |
| Non-text channel exists | `apps/JayeoneOS-Native/src/lib/sms-fallback.ts` |
| Money abstraction surface exists in UI | `apps/JayeoneOS-Customer/src/components/CheckoutModal.tsx`, `DisputeModal.tsx`, `TrustPanel.tsx`; Native `KhatabookScreen.tsx` (ledger), `PaymentSetupScreen.tsx` |

## Reasoning (≤120 words each)

- **C-3 PASS but under-scoped:** "icon+voice-first, Telugu-first" is directionally right but reads as text-first thinking with a Telugu font swapped in. Semi-literacy is a spectrum: many users read digits and their name, few read paragraphs. Money surfaces must be **numeracy-first** (large digits, rupee-symbol+number, audio readout), and the icon system itself needs validation — icons are a *learned* language too.
- **D-2 INCOMPLETE:** The proposal fixes the font stack but the evidence shows the font is not bundled anywhere — it silently depends on the device's system fonts. Low-end Android Telugu rendering is unpredictable (missing weights, poor hinting); worst case, missing glyphs render as tofu. D-2 must include a self-hosted, subsetted `Noto Sans Telugu` (woff2, `font-display: swap`, preload) — non-negotiable for offline rural use.
- **D-3/D-5 sequencing FAIL:** Wireframes and clickable prototypes are *designer hypotheses*. The 5-farmer session deferred to the "Endgame" (proposal C-6) means we build 13 screens of hypotheses and only then test them. Formative testing belongs BEFORE D-3: paper storyboards + the 5-farmer session (days, not weeks) to answer — do escrow states make sense as icons? which numbers matter? — then wireframe with evidence. Keep a second validation session after D-5 prototypes.
- **Voice pillar caution:** Telugu ASR on cheap devices in noise is a hope, not a foundation. Voice must be an *enhancement layer* over a tap-first UI that works 100% without it — the proposal's "voice-first" phrasing risks inverting that priority.
- **Withdrawn (non-blocking):** AA-contrast and 48px touch targets are correctly the floor, not the ceiling; outdoor/sunlight argues for AAA on money digits, which T-2's AAA tier already covers.

## Falsifiers I actually exercised
Read: i18n/index.ts (coverage), index.css + index.html + main.tsx (font loading), package.json (ASR plugin), screen/component lists. Searched repo for ASR accuracy/e2e evidence (none found).

## Strongest counter-argument to my own position (P5b)
Adding formative research before D-3 delays wireframes by weeks the owner may not want to spend, and the SMS fallback already provides a non-reading channel for money events. If the owner accepts the risk, deferring field research is a legitimate scope call — but it must be an *informed* call, not a default.

## Required fixes
1. **D-2 += bundled Telugu font** (self-hosted, subsetted, preloaded) — currently missing entirely.
2. **New D-0 (before D-3):** formative paper/storyboard session with ~5 farmers; findings gate D-3 wireframes and D-5 prototypes.
3. **Re-voice the pillar:** tap-first always-works UI; voice and icons as enhancement with graceful degradation (matches the repo's existing `sms-fallback.ts` philosophy).
4. **Money surfaces = numeracy-first** pattern added to D-4 (large digits, audio readout, rupee+number always paired).

**Sustained objections (must resolve before approval):** #1 and #2. **Withdrawn:** contrast/touch floors. **Non-blocking concern:** proxy-user/handover IA (a literate family member operating the app for the farmer) is unaddressed — log as follow-up issue, not a gate.
