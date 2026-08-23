## Summary
This PR implements **Phase 2 (Priority 1 & 2: i18n Initialization and Localization)** from the Master Execution Plan.

### Key Changes
1. **i18n Initialization** (Agent 14 I18N-1):
   - Added `import './i18n'` to `apps/JayeoneOS-Native/src/main.tsx`.
   - Flips `eval_i18n_system_initialized` from **FAIL** to **PASS** (Score increases to **72/76**).
2. **Expanded Shell Localization** (Agent 14 I18N-3):
   - Added 34 complete Telugu strings and Hindi fallback strings in `apps/JayeoneOS-Native/src/i18n/index.ts`.
3. **Safety Diagnosis ResultPanel Localization & ARIA live** (Agent 14 I18N-4, Agent 13 A11Y-9):
   - Wrapped `ResultPanel.tsx` in `useTranslation()`, replaced hardcoded English with localized keys.
   - Added `aria-live="polite"` to the diagnosis panel container.
4. **Backend Arbiter Message Localization** (Agent 14 I18N-5):
   - Localized triage conflict messages in `apps/os-gateway/src/features/arbiter/decision-service.ts` based on farmer language context.
5. **Robust Supabase Backend Module**:
   - Enhanced `SupabaseBackend` with `fetchWithRetry` and fallback to bundled resources.

### Verification
- Full eval suite: **72/76 PASS (94.7%)** — `eval_i18n_system_initialized` verified PASS.
- Pre-commit lint-staged / Husky passed clean.
