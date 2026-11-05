# r180 — Chair Z adjudication: AI farmer route candidates (PR #146)

**Date:** 2026-11-05 · **Seat:** Chair Z / Z.ai (read-only verification)
**Inputs reviewed:** PR #146 branch `review/2026-11-05-ai-route-attachments` @ `f4b409f` (3 files, docs-only)
**Verdict in one line:** Both candidates are **correctly quarantined as docs-only**; neither is safe to adopt as an application fix — one strategic idea (user_id mapping) and one security closure (self-stamp removal) are worth salvaging, but each candidate ships a fresh regression (SDK destructuring, plaintext bank writes) and leaves the actual blockers (live schema drift) unresolved.

---

## 1. What was actually executed (evidence log)

| # | Action | Result |
|---|---|---|
| E1 | Downloaded all 3 PR #146 files via raw + contents API (double endpoint) | SHA-256: farmer-context `72c37c45…8bb` **matches** handoff; payout-setup `1f0dd47b…5b7` **does NOT match** the handoff's `79e5602c…34f` (§7) |
| E2 | Read current main HEAD implementations (`origin/main` @ `902d900`) of both routes + all 8 imported helper modules | signatures verified: `withFarmerAuth(session, req)`, `checkRateLimit→boolean`, `apiSuccess/apiError`, `withErrorMonitoring`, `sendWhatsAppAlert`, `BankAccountCrypto/IfscCrypto` (plain objects, plaintext fallback in `decryptField`) |
| E3 | Live Supabase read-only catalog probes via `chair_probe_v1` (service-role, SELECT-only) | farmers = 36 cols (§ table below); orders/order_items/products column lists; FK list; `farmers.user_id` partial UNIQUE index; no CHECK constraint on `payout_kyc_status` |
| E4 | Live migration ledger vs main | 80 applied live vs 87 on main; **28 main migrations unapplied live**, incl. `20260825000005_encrypt_bank_fields.sql` (adds `*_encrypted` columns); 21 live-applied versions not on main |
| E5 | Real supabase-js **2.107.0** (main's pinned version) live probes, 10 cases, read-only | result keys exactly `["success","error","data","count","status","statusText"]`; live error codes reproduced: 42703 (`farm_name`), 42703 (`bank_account_number_encrypted`), PGRST116 (0-row and multi-row `.single()`) |
| E6 | GitHub context fetch | PR #142 (KYC use-time gate; adds admin RPC `verify_farmer_payout_kyc` stamping `VERIFIED/REJECTED/SUSPENDED`), PR #143 (chain repair, does NOT touch `20260825000005`), Issue #145 body, Issue #103 comment `6655665941` (contains no hashes) |
| E7 | **Two independent adversarial shadow agents actually executed** (Task IDs `R180-SHADOW-CONTEXT` / `R180-SHADOW-PAYOUT`, agent IDs `agent-abfd85a6…` / `agent-2e8a14d6…`) | all load-bearing claims re-verified by Chair; 1 shadow claim falsified (§5, DRIFT-1 side-discovery) |

**Live `public.farmers` (36 cols, E3):** id, name, phone, language, lat, lng, plot_boundary, crops, experience, joined_at, updated_at, planting_dates, crop_planting_dates, auto_list_products, farm_size_acres, onboarding_completed, cluster_id, user_id, consent_given_at, consent_version, reputation_level, total_scans, average_purity_score, order_completion_rate, streak_days, name_telugu, pan_number, cumulative_turnover, pan_verified_at, payout_digest_opt_out, payout_upi_pending, payout_upi_change_requested_at, payout_upi_id, bank_account_number, bank_ifsc_code, payout_kyc_status (TEXT, default `'UNVERIFIED'`).
**Absent live:** farm_name, location, name_te, preferred_language, kyc_status, bank_account_number_encrypted, bank_ifsc_encrypted.

---

## 2. Adjudication of the handoff's findings

| Handoff finding | Verdict | Evidence |
|---|---|---|
| **Blocker A** — SDK destructuring wrong (`farmer`, `recentOrders`, `farmerProducts`, `farmerItems`, `farmerRow`, `farmerCheck`, `updated`) | **CONFIRMED** | E5 probes 1–2: no such keys in supabase-js 2.107.0 results → all undefined → context GET and payout GET/POST always fall into `!farmer`/`!farmerRow` → **404 for everyone**. Nuances: (a) it is fail-closed, not a data-leak; (b) `tsc --noEmit` does **not** catch it because `getSupabaseServerAdmin()` returns `any` (`lib/supabase.ts:97,112`) under `strict:true` — only behavior tests catch it. |
| **Blocker B** — context selects `farm_name`/`location`, absent live | **CONFIRMED** | E5 probe 4/5: live `42703 column farmers.farm_name does not exist` — fails even after fixing A. The candidate's own comment ("select list now uses only columns that exist in the live schema") is **false**. |
| **Positive** — `user_id = session.userId` mapping direction | **CONFIRMED correct** | `with-auth.ts` sets `session.userId = auth.users.id`; live `farmers.user_id` has partial UNIQUE index → `.single()` is shape-safe (0 rows → PGRST116 → deliberate 404; duplicates impossible). Matches the control pattern already used by `/api/products` and `/api/farmer/orders` (Issue #145). |
| **Blocker C** — payout bank details revert to plaintext | **CONFIRMED** | Candidate L133/L136 write `bank_account_number`/`bank_ifsc_code` plaintext (envelope write from main L107/L111 dropped). Columns exist live, so the write succeeds once destructuring is fixed. Also **fails the repo's own gate**: `.agents/evals/behavioral/tests/test_phase6_compliance.py::test_L7W_payout_setup_encrypts_on_write` asserts `"BankAccountCrypto.encrypt" in src` — absent from the candidate. After PR #143 lands, live will have the `*_encrypted` columns, making the plaintext write a regression in the target state too. |
| **KYC design decision** (pre-config gate; no self-verification) | **CONFIRMED as open decision, with two hard facts** | (1) Candidate's uppercase `'VERIFIED'` matches PR #142's admin RPC domain (`VERIFIED/REJECTED/SUSPENDED`). (2) Candidate correctly deletes main's self-stamp (`payout_kyc_status:"VERIFIED"`, main L85 — currently the only writer of that value repo-wide). Consequence: until #142 lands, the gate 403s for **all** farmers — acceptable only because the route is already fully broken today. |
| **Context metric correctness** (weeklyOrders is 30-day; revenue unfiltered; sleepingCustomers=0; hard-coded defaults) | **CONFIRMED and amplified** | L34–35/L71 (30-day window labeled `weeklyOrders`); L58–62 (revenue: no date, no payment_status, no refund exclusion — cancelled orders' items still count; `.neq('status','CANCELLED')` only guards the orders query); L74 `sleepingCustomers: 0`; L69–75 fake farm/location/crops. Amplification: the Telugu greeting renders it as **today's** count (`useFarmCompanion.ts:67` "మీకు ఈరోజు ${f.weeklyOrders} orders"), and the schema ships a purpose-built `orders.week_start` + index the query ignores. |
| **Notification before DB commit; input controls; farmer_id in request type** | **CONFIRMED** | Alerts at L117/L131 precede the update at L139; a failed update = false "change initiated" alert. `farmer_id` (L12) is never read by POST — dead client-supplied ID. Empty body `{}` writes only `updated_at` and reports success; invalid JSON → 500 not 400. |

**Falsified / stale items**
- *Shadow hypothesis "order_items.product_id ON DELETE SET NULL erases sales history"* — **FALSIFIED against live**: the live FK is `ON DELETE RESTRICT` (E3). Side-discovery: the repo's `init_schema.sql:219` says `SET NULL` and **no migration alters it** → the init file was edited after being applied live (new drift fact, §5 DRIFT-1; PR #143 scope).
- *Candidate comment "crop_planting_dates do not exist"* — **FALSE**: the column exists live (E3) and is the one onboarding actually writes (`api/onboard/route.ts:112,354`). The candidate switched the response to `planting_dates`, which **no app code writes** → `cropPlantingDates` is effectively always `[]` (and has zero frontend consumers — dead field).
- *"TS strict would catch `mask(null)`"* — **FALSIFIED**: admin client is `any`, compiles clean; runtime is safe anyway (`maskField(null)`→`'****'`→null).
- The handoff's own factual claims all reproduced (B, C, column lists) — no stale statements found in the handoff itself.

---

## 3. New defects found (Chair + shadows, adjudicated)

**Payout candidate**
- **PAY-N1 (blocker for adoption)** — fails `test_phase6_compliance.py` L-7 write-path assertions (see §2 Blocker C).
- **PAY-N2 (major, pre-existing on main)** — `cron/activate-payout-upi` activates a staged UPI after 24h with **no KYC/status re-check and an unconditional `.eq('id')` update**. A farmer who stages a UPI while VERIFIED, then is SUSPENDED, still gets the new UPI activated. The candidate's "self-verification stays closed" comment overstates: the money-routing change point remains ungated. Note: PR #142 modifies `cron/payout`, **not** `activate-payout-upi`.
- **PAY-N3 (minor-major, pre-existing)** — lost-update race: a POST landing between the cron's SELECT and UPDATE has its `payout_upi_pending` nulled while the old UPI activates, after the farmer was told "activated after 24 hours".
- **PAY-N4 (minor)** — JSON `null` bypasses validation but is written: `{"payout_upi_id":null}` fires the alert, **clears a staged change**, returns "successfully updated"; `{"bank_ifsc_code":null}` blanks the column skipping the regex.
- **PAY-N5 (minor)** — `maskField` returns `'****'+last4`, so stored values ≤4 chars are returned **in full** inside the "mask" (`"123"` → `"****123"`); no min-length validation exists; GET also double-calls `mask` (double decrypt).
- **PAY-N6 (minor)** — no digits/length validation or trimming on `bank_account_number`; UPI regex unbounded (`.@.` passes).
- **PAY-N7 (info)** — no frontend consumer of `/api/farmer/payout-setup` exists; `jayeon_evals.py:1322` KYC probe passes **vacuously** on the candidate (substring `kyc_status` ⊂ `payout_kyc_status`; `"verified"` ⊂ the 403 error string) — exactly the string-presence trap the QA seat warns about.
- **PAY-N8 (info)** — `sendWhatsAppAlert` never throws (try/catch → false, 15s `AbortSignal.timeout`), but two inline awaited alerts can stall POST ~30s **before** the write.
- **PAY-N9 (minor)** — GET returns raw `bank_ifsc_code` (L54) while POST masks it — inconsistent exposure policy.
- **PAY-N0 (nuance)** — as written, POST 404s at the `farmerRow` check **before** any write: the plaintext write is currently unreachable (fail-closed). The danger materializes on a *partial* fix (fix destructures 1–2 but not 3 → update executes → response-build `const {…} = undefined` throws → **500 after the write and after the alerts**).

**Context candidate**
- **CTX-N1 (major, pre-existing on main)** — the **only** frontend consumer (`useFarmCompanion.ts:32`) calls `fetch("/api/farmer/context")` with **no Authorization header** → `withFarmerAuth` 401s → the feature is dead end-to-end even with a perfect route.
- **CTX-N2 (major, pre-existing)** — `with-auth.ts` creates a fresh service-role client per request inside `authenticate()`, contradicting the repo's own P-1 lazy-singleton fix (socket exhaustion under load).
- **CTX-N3 (minor)** — `todaysCrops` has no `is_active`/stock filter and no ORDER BY; can list delisted products, nondeterministic top-5.
- **CTX-N4 (minor)** — NULL `customer_id` asymmetry: counted in orders, dropped from customers (`filter(Boolean)`).
- **CTX-N5 (minor)** — unbounded queries; `.in('product_id', …)` URL grows ~37 B/product (proxy 414 risk for large catalogs); 30-day order rows fetched only to count them.
- **CTX-N6 (minor, pre-existing)** — `apiSuccess` sets no `Cache-Control: no-store` (error path does).
- **CTX-N7 (minor, pre-existing)** — IP-keyed rate limit + Indian CG-NAT (many farmers per IP, 15/min) + fail-open when Upstash is down.
- **CTX-N8 (minor)** — the candidate's embedded fix-comment is materially false on two counts (farm_name/location still selected; crop_planting_dates does exist) — a trap for the next maintainer.
- **CTX-N9 (minor)** — `cropPlantingDates` now reads `planting_dates` (never written by app code) instead of `crop_planting_dates` (the onboarding-written column) — semantic drift on a dead field.
- **CTX-N10 (info)** — mislabeled 30-day count is user-visible as "today's orders" in the Telugu greeting.

**Cross-cutting**
- **DRIFT-1 (new fact)** — `order_items.product_id` FK: repo `init_schema.sql` says `SET NULL`, live catalog says `RESTRICT`, no migration bridges them → the init migration file was edited in place after being applied. Feeds PR #143's chain-repair scope.
- **CUSTODY-1 (§7)** — payout candidate's preserved bytes do not match the handoff's recorded SHA-256.

---

## 4. Seven seats — claims, shadows, dispositions

1. **Supabase JS / TS contract** — Claim: destructuring is wrong for SDK 2.107.0. Evidence: E5 (real client, live project). Shadow: proved with real results incl. error/null/multi/zero-row cases; **also proved `tsc` is blind (client typed `any`)** → disposition: confirmed; test must be behavioral, not type-level.
2. **Schema / migration DBA** — Claim: candidates vs live drift. Evidence: E3/E4 (36-col live list; 28 unapplied migrations incl. encrypt-bank-fields; #143 will add the encrypted columns). Shadow: ran both select lists against live (42703 vs clean); stale-schema-cache variant moot (PostgREST reloads per request). Disposition: candidates are tuned to **today's** live shape and regress vs the **post-#143** target shape; main is tuned to the target shape and fails today. Neither works in both.
3. **Auth / BOLA red team** — Claim: `user_id` mapping direction correct; no client-supplied IDs used for authorization. Evidence: `with-auth.ts`, partial unique index, candidate never reads `body.farmer_id`. Shadow: Farmer-A-token/B-row-ID — unreachable (ownership always derived); duplicate mapping impossible (unique index); NULL `user_id` farmers unreachable (correct). Service-role client means RLS is bypassed by design — authorization rests entirely on the WHERE clause; acceptable only while these routes stay server-side. Disposition: mapping salvageable.
4. **Payout / financial controls** — Claim: KYC gate + self-stamp removal correct but incomplete. Evidence: PR #142 RPC domain matches; no other writer of `VERIFIED` on main. Shadow: found the ungated activation path (PAY-N2) and the lost-update race (PAY-N3) — the *use-time* control the handoff demands is missing exactly at `activate-payout-upi`. Disposition: adopt the closure, add the cron-side gate (recommend as a #142 review comment).
5. **Cryptography / privacy** — Claim: plaintext write regression + mask edge cases. Evidence: candidate L133/136 vs main L107/111; `maskField` ≤4-char leak (PAY-N5); raw IFSC in GET (PAY-N9); phase-6 test red (PAY-N1). Shadow: no key needed to prove any of this — envelope format irrelevant since no envelope is ever written. Disposition: plaintext path must never ship.
6. **Farmer product / analytics domain** — Claim: metric definitions absent/wrong. Evidence: 30-day labeled weekly + rendered as "today"; revenue counts cancelled/unpaid/refunded items; `sleepingCustomers` hard-coded 0; `cropPlantingDates` reads a never-written column; `week_start` infrastructure unused. Shadow: split-farmer orders count once for "orders containing my products" (defensible) but revenue attribution via `product_id IN` is correct; NULL-customer asymmetry. Disposition: definitions must be pinned before the route ships, not after.
7. **QA / release / observability** — Claim: only behavior tests catch Blocker A. Evidence: `any`-typed client defeats typecheck; existing jest route-test pattern (mocked supabase) is the right vehicle; `jayeon_evals` KYC probe is string-presence and passes vacuously (PAY-N7); CI check-runs = 0 since 10/13, so tests must run pre-merge locally until CI is restored. Shadow: reintroducing the destructuring bug against a contract-shaped mock fails the 200-path assertion — verified logically against the mock pattern. Disposition: test matrix in §6.

---

## 5. Minimum safe patch design (do NOT adopt either candidate)

**Salvage from the candidates (2 items):** the `user_id` ownership mapping; the removal of the `payout_kyc_status:"VERIFIED"` self-stamp.
**Reject:** everything else — destructuring style, plaintext writes, column lists, metric code, notification ordering.

**Dependency order (schema → route → test → rollout):**

*Step 1 — route fixes on main against TODAY's live schema (no migration dependency):*
- Context route: keep main's `{ data: farmer, error }`; switch `.eq('id', session.userId)` → `.eq('user_id', session.userId)`; select `id, name, name_telugu, language, crop_planting_dates` (all live-verified); either rename `weeklyOrders` → `thirtyDayOrders` (and fix the greeting string) or compute a true week via `orders.week_start`; revenue query gains `.neq`-style status/payment filters (or is explicitly labeled "gross all-time items value"); handle `error` on all three metric queries separately from zero; drop or compute `sleepingCustomers`; document the hard-coded farm/location fallbacks as product decisions or remove them.
- Payout route: keep main's destructuring; all three lookups resolve via `user_id` then `.eq('id', farmerId)` on the update; select list **without** `*_encrypted` until #143 lands; GET masks account (as candidate does) **and** IFSC (PAY-N9); POST drops the self-stamp, accepts that the gate 403s for all farmers until #142's admin workflow lands (route is already dead today — locked-but-correct beats broken); move both alerts **after** a successful update; guard validations with `!= null` + length caps; 400 on unparsable JSON; ignore (or reject) `farmer_id`.
*Step 2 — after PR #143 merges and migrations apply:* restore main's envelope write path (`BankAccountCrypto.encrypt` + null plaintext) and envelope-first reads; add min-length validation so the mask can't echo a ≤4-char value whole.
*Step 3 — money-time controls (belongs in #142 scope, as a review comment):* `activate-payout-upi` gains a KYC/status re-check at activation + a conditional update (`.eq('payout_upi_pending', <read value>)`) or a transactional RPC; same for any settlement/claim path touching `payout_upi_id`.

---

## 6. Tests that must FAIL before the patch and PASS after

Jest + ts-jest, mocking `@/lib/supabase` with the **real contract envelope** (`{success, error, data, count, status, statusText}`) — this single choice is what makes the Blocker-A regression testable:

1. **Contract pin:** happy-path GET returns 200 with `data.farmer.*` — fails today (404) and fails if anyone reintroduces `{ farmer, error }` destructuring against the contract-shaped mock.
2. **Identity:** auth UID ≠ farmer-row UUID fixtures; owner 200/own data; second farmer's token gets 404 on both routes; `body.farmer_id` (any value) never changes the target row.
3. **Mapping edges:** 0-row `user_id` mapping → 404 (not 500); PGRST116 and simulated 42703 (missing column) → deliberate 4xx/5xx, never silent zeros.
4. **Schema compatibility:** mocked select-list validation against (a) live-shape fixture and (b) post-#143 fixture with `*_encrypted` — route must read envelope-first when present.
5. **Payout writes:** POST persists envelope in `bank_account_number_encrypted`, nulls plaintext, **never** plaintext-only; response contains no raw/envelope bank data; `test_phase6_compliance.py::test_L7W` runs as a merge gate.
6. **KYC:** farmer token cannot produce `payout_kyc_status='VERIFIED'` through any POST body; suspended farmer's staged UPI is **not** activated by the cron (currently fails — PAY-N2).
7. **Notification:** alert fires only after the update commits (order-asserting mock); failed update → no alert.
8. **Metrics:** fixture orders (cancelled, unpaid, partially-refunded, out-of-window, split-farmer, NULL customer) produce the documented counts; error ≠ zero.
9. **Negative BOLA sweep:** Farmer A cannot read/write Farmer B rows via either route or the cron path.

---

## 7. Chain-of-custody note (CUSTODY-1)

The preserved farmer-context file matches its recorded SHA-256 exactly; the payout-setup file hashes to `1f0dd47b24e3b5e796e0ee2091852841791cc103d356cc0f6eed8c4d4cc3c5b7`, not the `79e5602c…` recorded in the handoff (verified via two independent endpoints, git blob `9230053a`, size 7669). No line-ending/normalization variant matches. Either the file was modified after hashing or the hash was recorded from a different revision. Recommend the PR author re-pin the hash or annotate the revision history; until then, "preserved as received" is unverifiable for that one file. The Issue #103 posting carries no hashes, so the discrepancy is contained to the branch document.

## 8. Merge blockers vs follow-ups

**PR #146 itself:** keep draft, do not merge during review (per instruction). It contains only documentation; merging later is runtime-harmless but should wait until CUSTODY-1 is resolved.
**Blockers for any future application PR adopting candidate code:** SDK destructuring (A), live-schema column mismatch (B), plaintext bank writes + phase-6 gate (C/PAY-N1), KYC ordering dependency on #142.
**Follow-ups (pre-existing debt surfaced):** CTX-N1 companion-hook auth plumbing; CTX-N2 per-request admin client; PAY-N2/N3 cron activation gate + race (→ #142 review comment); eval probe fixes (Issue #145 part C + PAY-N7); IFSC masking consistency; input hardening; DRIFT-1 init-file drift (→ #143); CI restoration before any deploy-gated test claims.

*No application routes, migrations, data, credentials, or deployments were touched during this review. All database access was read-only (catalog + migration ledger + 10 SELECT probes). Two independent shadow agents were executed and their outputs adjudicated above.*

---

## r181 addendum (post-delivery corrections, per AGENTS.md §1 — corrections are additions, never edits)

1. **Falsified-shadow-claim count (E7):** the log line read "1 shadow claim falsified"; the correct count is **2** (the context shadow's `order_items … ON DELETE SET NULL` hypothesis and the payout shadow's "TS strict catches `mask(null)`" claim — both falsified in §2). The §2 record was always correct; only the E7 tally was off by one.
2. **Per-seat execution status (A2 disclosure):** of the seven seats in §4, exactly two had process-isolated executed shadows in r180 (context domain, payout domain); the remaining five were chair-run analyses backed by tool probes (E1–E6). §4's seat table describes the roles; this note states which were agent-executed.
3. **Follow-up delivered in r181:** the minimum safe patch (report §5, step 1) was proposed on branch `fix/r181-farmer-route-mapping-and-payout-gates` with the §6 test matrix partially implemented (20 behavior tests, red-leg 13/16). See the r181 receipt.
