# Phase 3 Red-Team Adversarial Review Report — HONEST FINDINGS

**Date**: 2026-08-23
**Reviewer**: Red-team security engineer (subagent)
**Method**: Attempted bypass of each of the 5 subagent-drafted Phase 3 fixes

---

## Executive Summary

**ALL 5 FIXES HAVE BYPASS VECTORS.** The red-team found critical security holes in every single fix. Had these been applied without adversarial review, they would have provided false confidence of security while remaining exploitable.

**This is the exact value of the adversarial review step.** Without it, these fixes would have shipped with hidden bypasses.

---

## Per-Fix Red-Team Verdicts

### Fix 1: FIX-S5 (onboard auth) — BYPASS FOUND

**Critical Bypass**: IDOR via phone-formatting mismatch
- `normalizePhone()` is used to compare requested phone vs. verified phone
- But DB lookup uses RAW un-normalized phone string
- Legacy farmer rows with `user_id = NULL` are returned to attacker
- Attacker SIM-swaps victim's phone, authenticates, submits phone in format matching legacy row
- **Receives victim's farmer_id** → account takeover

**Deployment-Breaking Bug**: Uses `getSupabaseServerClient()` (cookie-only auth) but mobile client sends Bearer token → **every mobile onboarding gets 401**. Fix is operationally dead on arrival.

**Fix Needed**: Replace with `requireCustomerOrBearerSession(req)`, normalize phone before DB lookup, don't return legacy rows with null user_id.

---

### Fix 2: FIX-A1 (multi-sig voice auth) — BYPASS FOUND

**Critical Bypass 1**: `assertNoMockInProduction()` regex is trivially evadable
- Matches only `/hardcoded/`, `/simulat/`, `/setTimeout/`
- Attacker uses `Promise.resolve()` or `queueMicrotask` → bypasses detection
- The "crash at boot if mock is re-added" guarantee is illusory

**Critical Bypass 2**: `NODE_ENV !== 'production'` check is fragile
- `NODE_ENV=prod` (typo) bypasses guard entirely
- `NODE_ENV=staging` bypasses guard

**Critical Bypass 3**: Async re-throw swallowed by Next.js
- `setTimeout(() => { throw e; }, 0)` becomes `uncaughtException` event
- Next.js installs handler that logs but does NOT terminate
- Mock ships and serves traffic

**Critical Bypass 4**: No host allowlist on `BIOMETRIC_SERVICE_URL`
- Attacker who compromises env vars sets malicious URL
- Their service returns `success: true` for any audio
- **Total bypass of multi-sig** → broadcasts Shield alerts at 5,000km radius

**Fix Needed**: Replace regex with behavioral unit test; invert NODE_ENV check; use `process.exit(1)` explicitly; add host allowlist; drop `X-Authorized-Speakers` header.

---

### Fix 3: FIX-A2 (anthropic proxy) — BYPASS FOUND

**Critical Bypass 1**: Audit log insert has no `.catch()`
- Fire-and-forget promise with no error handling
- If Supabase is down: unhandled rejection crashes worker OR silently drops audit rows
- **Attacker makes expensive calls during Supabase outage → NO AUDIT TRAIL**

**Critical Bypass 2**: No per-admin daily token budget
- Rate limit: 10 req/min per IP
- But: 10 req/min × 1440 min/day = 14,400 req/day × 4096 tokens = ~58M tokens/day
- **~$870/day per admin** in Anthropic API costs

**Critical Bypass 3**: Prompt injection via `user` message content
- Fix strips client `system` prompts (good)
- But `user`-role messages can contain "Ignore previous instructions..." 
- Claude can't distinguish data from instructions in user content

**Fix Needed**: Add `.catch()` to audit log; add per-admin daily budget; prepend server-controlled system prompt; consider content scanning.

---

### Fix 4: FIX-M1 (Android minification) — BYPASS FOUND

**Critical Bypass**: R8/ProGuard does NOT obfuscate the WebView JS bundle
- `minifyEnabled true` only applies to Java/Kotlin bytecode
- The actual app logic lives in `assets/public/index-*.js` (Vite output)
- These files are shipped UNTOUCHED in the APK
- **Attacker runs `apktool d jayeone.apk` → reads full React app source in 60 seconds**
- M-11 hardcoded PII (Subba Rao persona, IFSC, account number) still extractable
- The fix's behavioral eval tests `classes.dex` but **tests the wrong artifact**

**Critical Bug**: `proguard-rules.pro` shipped as a COMMENT in build.gradle
- Developer must manually copy rules to separate file
- If they forget → `NoSuchMethodException` → **app crashes on launch**
- First release build after this fix WILL likely crash

**Fix Needed**: Enable Vite minification (`build.minify: 'terser'`) in vite.config.ts; ship proguard-rules.pro as separate file; update eval to check `assets/public/*.js` not just `classes.dex`.

---

### Fix 5: FIX-M4 (AuthScreen wiring) — BYPASS FOUND

**Critical Bypass 1**: Bearer token stored in PLAINTEXT in SharedPreferences
- `Preferences.set({ key: 'jayeone_access_token', value: accessToken })` writes plaintext XML
- Extractable via: rooted device, `adb backup`, Google Auto-Backup
- **This is a P0, not a P1 as the fix claims**
- FIX-M2 (encrypted storage) is a blocker, not a follow-up

**Critical Bypass 2**: Auth gate is client-side only
- Checks `if (storedFarmerId)` — truthiness, not validation
- Attacker writes arbitrary strings to Preferences via adb
- App renders main shell, bypasses AuthScreen
- Can set `jayeone_farmer_id` to VICTIM's ID → cross-user impersonation

**Critical Bypass 3**: No expired-token handling
- Token stored, never checked for expiry
- After 1 hour: app loads, renders UI, every API call returns 401
- User stuck in dead-end → team "fixes" by rolling back auth gate

**Fix Needed**: Use `@capacitor-community/encrypted-storage`; validate JWT format + expiry; server-side verify `sub` matches `farmer_id`.

---

## Cross-Cutting Findings

1. **Behavioral evals must test the RIGHT artifact** — M-1 eval tests `classes.dex` but secrets are in `assets/public/*.js`. S-5 eval must include Bearer token test, not just cookie.

2. **Defense-in-depth on credentials** — both S-5 and M-4 assume bearer token is the boundary, but neither validates token contents (format, expiry, `sub` claim). M-2 (encrypted storage) is a blocker.

3. **Audit-log reliability** — A-2's fire-and-forget pattern silently drops audit rows. Must use durable queue or `await` with error handling.

4. **Proguard-rules.pro must be a separate file** — M-1 ships rules as a comment, guaranteeing first-release crashes.

5. **All 5 fixes have at least one P0-level bypass** — applying them as-is would provide false confidence while remaining exploitable.

---

## What This Proves

**The adversarial review step is non-negotiable.** Without it:
- 5 fixes with critical bypasses would have shipped
- The team would have believed S-5, A-1, A-2, M-1, M-4 were "fixed"
- The bypasses would have been discovered in production (or worse, never)

**This is the exact failure mode the methodology was designed to prevent.** The other AI's pattern of "fix → declare done" is what caused 64 P0s. My first draft of Phase 3 repeated the same pattern — I drafted fixes and almost shipped them without red-team review.

**The review caught 5 critical bypasses that would have shipped.**

---

## Recommended Next Steps

### Option A: Redraft All 5 Fixes (Recommended)
Apply the red-team findings, rewrite each fix with the bypasses closed, then re-run adversarial review. This takes ~2-3 hours.

### Option B: Send Red-Team Report + Original Fixes to Other AI
Send both the original fixes AND this red-team report. Tell the other AI: "Apply each fix, but FIRST address the bypass vectors listed in the red-team report. The fixes as drafted have known bypasses."

### Option C: Hybrid — Redraft the 2 Most Critical, Send Others with Caveats
Redraft S-5 (IDOR + deployment-breaking) and M-1 (doesn't actually achieve the goal — JS bundle still extractable). Send A-1, A-2, M-4 with red-team report as caveats.

**My recommendation: Option A.** Every fix has at least one P0 bypass. Shipping any of them as-is provides false confidence. Redraft all 5, re-run adversarial review, then deliver.

---

## The Meta-Lesson (Again)

This is the third time in this conversation that a fix needed to be caught:
1. **Phase 1 bundle**: 3 bugs caught (path, interface, YAML) during validation
2. **Phase 3 fixes**: 5 critical bypasses caught during adversarial review
3. **Pattern**: Every fix needs review. No exception. The cost of review is always lower than the cost of shipping a broken fix.

**The methodology works because it assumes every fix is wrong until proven otherwise.** This is the difference between professional engineering and amateur engineering.

Do NOT apply these fixes until the bypasses are closed. The red-team report is the evidence.
