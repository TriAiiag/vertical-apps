# R180-SHADOW-PAYOUT — verbatim dispatch

Dispatched 2026-11-05, Task tool, subagent_type=general-purpose, model=sonnet (executed on glm-5.3).

---

You are an ADVERSARIAL SHADOW code reviewer (independent agent, Task ID: R180-SHADOW-PAYOUT). Your job: try to DISPROVE the primary reviewer's conclusions and find defects they missed. Research only — do NOT modify, create, or delete any file. Do not use any credentials or network calls.

CONTEXT: Repo = /home/z/my-project/vertical-apps (use `git -C /home/z/my-project/vertical-apps show origin/main:<path>` to read files at main HEAD; working tree is stale — always read via git show).

MATERIAL UNDER REVIEW (read these files):
- /home/z/my-project/r180-work/payout-setup.candidate.ts.txt — AI-generated CANDIDATE replacement for apps/os-gateway/src/app/api/farmer/payout-setup/route.ts (documentation-only, not compiled)
- /home/z/my-project/r180-work/main-payout-setup.ts — CURRENT route implementation on origin/main
- /home/z/my-project/r180-work/main-field-crypto.ts — lib/security/field-crypto.ts on main (BankAccountCrypto/IfscCrypto are plain objects; encryptField produces "enc:<nonce>:<ciphertext>" envelopes; decryptField has a PLAINTEXT FALLBACK for non-envelope input; maskField returns "****"+last-4, and "****" on error/empty)

VERIFIED GROUND TRUTH (already proven with live read-only probes; take as fact):
- supabase-js 2.107.0 results have keys exactly ["success","error","data","count","status","statusText"] — no "farmer"/"farmerRow"/"farmerCheck"/"updated" keys. Candidate-style destructuring yields undefined for those.
- Live public.farmers (36 cols) HAS: payout_upi_id, payout_upi_pending, payout_upi_change_requested_at, bank_account_number, bank_ifsc_code, payout_kyc_status (TEXT, default 'UNVERIFIED', NO check constraint), phone, user_id (partial unique index), updated_at. DOES NOT HAVE: bank_account_number_encrypted, bank_ifsc_encrypted, kyc_status.
- Live migration ledger: 80 applied; 28 migrations on main NOT applied live, including 20260825000005_encrypt_bank_fields.sql (which adds the *_encrypted columns). PR #143 (open) repairs and rehearses the pending chain — after it lands, live WILL have the encrypted columns.
- PR #142 (open) adds admin RPC verify_farmer_payout_kyc(p_farmer_id, p_decision IN ('VERIFIED','REJECTED','SUSPENDED'), ...) that stamps farmers.payout_kyc_status; value casing is UPPERCASE 'VERIFIED', matching the candidate's gate. On current main the ONLY code that ever sets payout_kyc_status='VERIFIED' is the route's own POST self-stamp (line ~85), which the candidate removes.
- Cron route apps/os-gateway/src/app/api/cron/activate-payout-upi/route.ts exists on main (24h UPI activation).
- sendWhatsAppAlert(phone, text) exists (lib/integrations/whatsapp.ts:131); it returns false when WHATSAPP_TOKEN/PHONE_NUMBER_ID env vars are missing; check whether it can THROW on fetch errors.
- withFarmerAuth passes (session, req), session.userId = auth.users.id. checkRateLimit returns Promise<boolean>. withErrorMonitoring(handler, {route, method}) exists.
- Jest + ts-jest used for route tests (existing tests mock @/lib/supabase).

KNOWN FINDINGS ALREADY LOGGED by the primary reviewer (do NOT simply repeat; go BEYOND or attack them):
A. Destructuring bug on all 4 queries → GET always 404; POST always 404 at the farmerRow check (fail-closed; update never reached).
B. Partial-fix trap: if someone fixes the first two destructures but not the third, the .update() EXECUTES, then destructuring `updated` (undefined) at the response-build line throws TypeError → 500 AFTER the DB write + after WhatsApp alerts already sent.
C. Plaintext bank write regression: candidate writes bank_account_number / bank_ifsc_code plaintext columns (drops the envelope write main has). Columns exist live so the write would succeed once destructuring is fixed.
D. KYC gate reads payout_kyc_status !== "VERIFIED" → 403; on current main nothing can set VERIFIED for a farmer (only self-stamp, removed by candidate) → POST permanently locked until PR #142's admin workflow lands (ordering dependency).
E. GET returns raw bank_ifsc_code (unmasked) while POST masks it — inconsistent.
F. Alerts sent BEFORE the DB update commits; a failed update = false alert (notification-before-commit).
G. farmer_id in the request interface is never read (dead client-supplied ID).
H. Empty-body POST {} still writes updated_at and returns "successfully updated" (misleading no-op); invalid JSON body → 500 instead of 400.
I. BankAccountCrypto.mask(farmer.bank_account_number) may receive null → potential TS strict-mode compile error (mask expects string).

YOUR TASKS:
1. Try to FALSIFY any of A–I from the two files + repo code.
2. Find NEW defects. Hunt specifically:
   - TypeScript adoption blockers: check the candidate against the repo's actual tsconfig (git show origin/main:apps/os-gateway/tsconfig.json — strict? noUncheckedIndexedAccess?) and imported symbol shapes (e.g., destructuring `const { bank_ifsc_code, bank_account_number, ...payoutSafe } = updated as Record<string, unknown>` — is `updated` possibly null under the REAL contract even after fixing destructuring? What does .update().select().single() return when 0 rows match?).
   - Concurrency/races: two parallel POSTs, POST racing the activate-payout-upi cron, KYC suspension racing a pending UPI activation (payout_upi_pending set, then admin suspends KYC, then cron activates — does activation check KYC? READ the cron route on main and check).
   - The 24h activation flow: candidate stages payout_upi_pending; verify the cron activation semantics still hold (does activate-payout-upi copy payout_upi_pending -> payout_upi_id and clear pending? Any KYC check there?).
   - Response-contract compatibility: find the frontend caller of /api/farmer/payout-setup (git grep) and compare expected response keys (payout_upi_id, bank_account_number, bank_ifsc_code masked?, payout_kyc_status, message, payout.*) against what the candidate returns — including the GET key `bank_account_number` now possibly returning "****1234"-style masked value vs previous null/full.
   - Input validation gaps: UPI regex acceptance of absurd lengths, bank account number has NO validation (length/digits), no normalization (whitespace), unicode tricks on IFSC.
   - PII/log leaks: console.error paths, Sentry capture of body?
   - The `=== "****"` masking logic: maskField returns "****"+last4 — for a 1-4 char plaintext account number, what does the response leak? e.g. account number "123" → mask returns "****123" → response contains the FULL account number. Check this edge case against maskField code.
3. For each finding: one-line claim, exact file+line evidence (quote), severity (blocker/major/minor), concrete falsifier (test/command).

RETURN FORMAT (single final message):
## Falsification attempts
- For each of A–I: CONFIRMED / WEAKENED / FALSIFIED + one line evidence.
## New findings
- [PAY-N1] severity | claim | exact evidence (file:line + quote) | falsifier
## Cron-activation interaction verdict
- what activate-payout-upi does on main and whether the candidate's staging interacts safely with it.
Keep it under 900 words. Quote line numbers precisely.
