# FDATG field-level authority matrix — authoritative record (R302 as amended · R304 consolidation)

> **Artifact status (binding, per GPT Chair R304 §4):** this file is an **inventory / design artifact**.
> It is **NOT** an approved policy, **NOT** a legal opinion, and **NOT** a security certification.
> Legal classifications remain UNVERIFIED until qualified counsel validates; live-database claims
> remain quoted (not re-probed) Chair/owner evidence.

**Source baseline (pinned):** `main@a4a0d08ecd253e103c412325aa8a7fe1fc31e8f3`
**Machine evidence of record:** [`r301-fdatg-census.json`](r301-fdatg-census.json) (committed at `dc8da5b`) — census figures of record are those re-derived in R302 from this JSON, NOT the prose figures in older comment bodies.
**Per-field annex (historical, preserved verbatim):** [`r301-fdatg-matrix-v1-annex.md`](r301-fdatg-matrix-v1-annex.md)

## 0. Provenance, adjudication and binding amendments

### 0.1 Provenance chain (all @ the pinned baseline)

| Step | Artifact | Where |
|---|---|---|
| 1 | Matrix v1 (per-field, 48-row farmers table, A–H) | #151 comment 6725718873 |
| 2 | Matrix v2 (subject-grouped, A–P) | #151 comment 6725721719 |
| 3 | R302 reconciliation (v2 = challenge target *as amended*; v1 = annex; census re-derivation) | #151 comment 6726078363 |
| 4 | Gemini bounded six-lens challenge (18 findings, evidence-classed) | #151 comment 6728983720 |
| 5 | Z r303 verifier fact-check (class-A direct source reads) | #151 comment 6729118552 |
| 6 | GPT Chair R304 adjudication + this durable consolidation | #103 comment 6729444669 → this commit |

### 0.2 R304 adjudication record (Chair dispositions — binding on this record)

| # | Item (challenge ref) | Disposition | Binding notes |
|---|---|---|---|
| 1 | Public trace disclosure (L1-C2) | **ACCEPT** | Serious launch blocker for the public trace feature. Disclosure inventory **includes scouting images and voice-derived fields**. Raw GPS coordinates and verbatim `full_response` exposure are **NOT** claimed (route returns an `isGpsVerified` boolean and two `full_response` subfield extractions). |
| 2 | Groq voice processing (L2-C1) | **ACCEPT** | Voice-feature release blocker pending owner and qualified privacy/legal decisions. Processor contracts, retention, processing region and legal basis remain **UNVERIFIED** until evidence + qualified counsel. Transcription is **not automatically characterized as biometric authentication**. |
| 3 | Arbiter queue (L3-C2) | **REJECT** | The claim that the escalation queue is currently broken at the pinned baseline is rejected (r133 fix is present; filter matches the `'pending'` DEFAULT). The **separate design decision** — whether AI diagnosis recommendations require a qualified human Agronomist gate before reaching farmers — is preserved as an open human decision. |
| 4 | `full_response` exposure (L3-C3) | **CORRECT** | Selected fields are extracted (`trust_envelope.market_grade`, `acoustic_note`); the entire JSONB is **not** returned verbatim. The remaining exposure of unscrubbed voice-derived free text is a valid concern. |
| 5 | Consent (L2-C3) | **ACCEPT** | `consent_log` exists and onboarding writes it fail-closed. The authority/reconciliation of live-only `farmers.consent_given_at` / `consent_version` columns remains **unresolved** pending Chair-only live evidence. |
| 6 | Remaining Gemini claims | **PRESERVE CLASSES** | Evidence classes (A/D/E) preserved as filed. Class-E assumptions are **not** promoted into confirmed facts or launch blockers without evidence. |

### 0.3 R302 binding amendments (carried from the r302 reconciliation — these amend the v2 body below)

1. **AI / third-party flows (v2 §J):** the `diagnose` chain at the pinned baseline is Gemini 1.5 Flash (US) → Anthropic Claude (US) → local wisdom. **Groq is an active farmer-voice processor** (`transcribe` → Groq Whisper-v3; `whisper/detect` → Whisper-large-v3); it was missing from both matrix drafts and is now part of the record. Legal basis for all cross-border AI/voice flows: **UNVERIFIED** (counsel gate).
2. **Census figures of record (machine, re-derived from the committed JSON):** 63 canonical / **25 out-of-band** CREATE-bearing tables; 62 app-touched tables; 34 app-called RPCs; 18 cron routes; `farmers` = 39 canonical-declared columns (v1's 48 rows = 39 + 9 live-side); no-DDL set = 16 app-referenced (12 write / 4 read-only) + 3 policy-only (`product_reviews`, `saved_addresses`, `wishlist_items`) + the `iv_2026_06/07/08` partition group (= v1's 20-row list).
3. **World-read (F-02) precision fix:** v1's "33 canonical / 14 oob `USING(true)`" count was a **parser role-loss artifact** (47 policy statements with only a command slot and no TO role); raw-SQL inspection shows most are `service_role` management policies. The real anon-readable set is the enumerated per-table list in v1 §F, not the headline count.

### 0.4 Z r303 verifier fact-check (class-A direct reads — adopted by R304)

- **L1-C2 confirmed and expanded:** `api/public/trace/[decisionId]/route.ts` has no auth check, uses the service_role (RLS-bypassing) client, and returns `farmers.name`, `farmers.area`, the `isGpsVerified` boolean, `disease`, `confidence` (as `purityScore`) — **plus** `scouting_images` and the voice-derived `whisper_note`/`acoustic_note`, a larger surface than the challenge stated. Route cached 5 minutes. The in-code comment "Return only safe fields for public viewing" contradicts the payload.
- **L2-C1 confirmed:** `transcribe` Tier 1 = Groq Whisper-v3; `consent_log` CHECK allows only `privacy_policy|terms|marketing|data_processing` — no voice/biometric consent type exists.
- **L3-C2 stale:** the quoted `admin/arbiter-review` comment is the r133 fix record; the corrected filter `.or('final_status.eq.REJECTED_BY_SAFETY,review_status.eq.pending')` matches the column DEFAULT. Queue fixed at baseline → R304 disposition #3.
- **L3-C3 precision-corrected:** two subfield extractions, not verbatim → R304 disposition #4.
- **L2-C3 correction accepted:** `onboard/route.ts` is fail-closed (403 unless `consent_given === true`; `consent_text_version` whitelist; `consent_log` INSERT before farmer INSERT) → R304 disposition #5.
- Spot-checks confirmed: L5-C1 (English-only onboarding error strings), L6-C1 (Groq → Gemini → English `Transcription tool offline.` fallback chain; no Telugu fallback).

### 0.5 Post-adjudication corrections applied to the record

- v2 §N "public/trace UNMASKED … masking decision pending" is superseded: per R304 #1 this is a **P0 launch blocker for the public trace feature** (disclosure inventory per §0.4).
- v2 §J AI flows carry the R302 §0.3-1 amendment (Groq voice entry + UNVERIFIED legal basis) and the R304 #2 voice-feature release-blocker status.
- v2 §E/consent rows carry the R304 #5 correction (consent capture exists fail-closed; live-column authority open, Chair-only).
- The escalation-queue "broken" framing is rejected (R304 #3); the Agronomist-gate design decision remains open in the human queue (§2).

## 1. Authoritative matrix body — v2 (sections A–P), verbatim from #151 comment 6725721719, as amended by §0

*The body below is preserved byte-for-byte from the issue comment for diff-auditability. Where any body line conflicts with §0, **§0 wins** (this is the R302 "as amended" rule, restated by R304).*

---

# Z r301 — FDATG field-level authority matrix v0.1 (design/inventory deliverable, machine-derived)

**Dispatch:** Chair R301 §5 (#103 #6725455668) + #151 cross-link #6725459115: produce the machine-derived table/column + actual writer/reader + purpose/provenance + principal/action + enforcement + audit + retention/share/correction/appeal matrix. **This is an inventory, not a policy.** No field whitelist, consent text, retention decision or AI-training permission is approved here; legal classifications are marked UNVERIFIED pending qualified Indian counsel (per R301 §2.10–2.11: DPDP correction/erasure = §12, grievance = §13, phased commencement 13-May-2027 per G.S.R. 843(E)).

**Baseline:** `main@a4a0d08ecd253e103c412325aa8a7fe1fc31e8f3` (worktree-verified). **Method:** machine derivation script `scripts/r301_fdatg_matrix.py` (Z sandbox): parses all 87 canonical `supabase/migrations/*.sql` + 70 out-of-band `apps/os-gateway/scripts/sql/*.sql` for CREATE TABLE / ADD COLUMN / CREATE POLICY / GRANT / `USING(true)`; walks `apps/os-gateway/src/**.ts(x)` for every `.from('<table>')` (op + file:line) and `.rpc('<fn>')`; censuses cron routes and Storage refs. Census JSON retained (`r301-work/fdatg-census.json`, 63 canonical + 19 OOB tables, 62 app-touched tables, 34 app-called RPCs, 18 cron routes). No live DB access; live-DB facts are quoted (class D) from Chair r288/r292 and r244 role simulations only.

**Evidence classes:** `A` = machine-verified at pinned SHA this turn · `D` = live-DB-dependent, quoted from Chair probes · `E` = never executed / assumption. **UNVERIFIED** marks anything lacking either.

**Route legend** (all under `apps/os-gateway/src/`): `onboard`=`app/api/onboard/route.ts` · `otp/verify`=`app/api/auth/otp/verify/route.ts` · `context`/`payout-setup`/`farmer-orders`=`app/api/farmer/…` · `products-api`=`app/api/products/route.ts` · `pub/products`·`pub/farms`·`pub/trace`=`app/api/public/…` · `diagnose`=`app/api/diagnose/route.ts` · `arbiter`=`app/api/arbiter/session/route.ts` · `admin-vfy.tsx`=`app/admin/farmer-verification.tsx` (**browser-side client**) · `admin/cust`=`app/api/admin/customers/route.ts` · `admin/cust-dash.tsx`=`app/admin/customer-list-dashboard.tsx` (**browser-side**) · `checkout`=`app/api/orders/checkout/route.ts` · `webhook`=`app/api/orders/webhook/route.ts` · `train-data`=`lib/ai/training-data.ts` · `notif`=`lib/services/notification-sender.ts` · `retention`=`app/api/cron/data-retention/route.ts`.

**Principal legend:** `anon` (no auth) · `auth:F` (farmer session) · `auth:C` (customer) · `ADMIN-PW` (shared `ADMIN_PASSWORD_HASH` holder) · `service` (service_role) · `CRON` (cron-secret holders, Vercel + pg_cron GUC).

**DB enforcement shorthand:** policies are quoted from source at pinned SHA; the live policy set is known to diverge from both trees (r297: name-fossils, four policy lineages, live-only policies) — live `pg_policies` is class D and must be dumped before any cutover.

---

## A. `farmers` — identity & contact (subject: farmer)

| Field | Purpose (evidenced) | Sens | Lineage (source) | Writers → Readers (actual, class A) | Principals/Actions | DB enforcement @pinned | Audit | Retention | Rights surface |
|---|---|---|---|---|---|---|---|---|---|
| `farmers.id` | surrogate row key, child-FK anchor (R301 §2.1 design principle) | key | `20260730000000_init_schema.sql` | W: `otp/verify:94` (upsert **collapses id=auth UID**), `onboard:343` (same) · R: `context:21`, `payout-setup:32,80,118` (**wrong key = auth UID**), `farmer-orders:30` (via user_id) | service W/R; auth:F R (wrong-key 404s, N-GEM-1/F-04) | oob `8.1` + canonical chain; no owner predicate on id | none | none | correct:— · erase:— · export:— · appeal:— |
| `farmers.user_id` | Auth-UID binding (ownership spine) | key | `init_schema` (+ live partial-unique-index variant: class D) | W: `onboard:283` (legacy phone-bind, **error discarded**), `otp/verify:94` · R: `farmer-orders:30`, `products-api` | service W | **no DB owner of the mapping** (r297 root cause); live partial-unique index in no committed SQL (D) | none | none | correct:— · erase:— · export:— |
| `farmers.phone` | identity resolver (OTP match) — **also the de-facto login key** | PII-direct | `init_schema` (UNIQUE NOT NULL canonical); live rows: 36/36 `user_id NULL` (D) | W: `otp/verify` upsert, `onboard` · R: `onboard:197-202` match, `sms-ingest`, `orders/track` (customer-side lookup by phone only) | service W/R; anon enumerable via `orders/track` (phone→has-orders oracle, lens-2 privacy note) | oob `8.1:22-23` "Enable read for all" SELECT `USING(true)` → anon read (F-02 class) | none | none (no phone change/unlink route — I-5) | correct:— · erase:— · export:— · appeal:— |
| `farmers.name`, `farmers.name_telugu` | display name (EN/TE) | PII-direct | `init_schema` (canonical); live `name_telugu` also from manual DDL (r297, D) | W: `otp/verify` upsert ("Farmer <last4>"), `onboard` · R: `pub/trace:60` (**unmasked**, N-GEM-3), `pub/farms:50` (masked `R***`), admin UIs | service W; anon R via trace | world-read class above | none | none | correct:— · erase:— · export:— · disclose:**public trace unmasked** · appeal:— |
| `farmers.date_of_birth` | KYC/age evidence (onboard form) | PII-bio | `20260825000008_farmers_dob.sql` | W: `onboard` (DOB write; live census: column absent → 500 class, r297 §2) · R: — | service W | no column-level restriction beyond table class | none | **none** | correct:— · erase:— · export:— |
| `farmers.language` | UI language pref | pref | `init_schema` | W: `onboard` · R: `context` (as `preferred_language`, drift note r297 §4) | service | world-read class | none | none | correct:partial (onboard only) · erase:— |
| `farmers.farm_name` | storefront display | PII-direct | `init_schema` | W: `onboard` · R: `context` (column drift), store pages | service | world-read class | none | none | disclose:storefront (via products) |
| `farmers.created_at`/`updated_at`/`onboarded_at` | row metadata | meta | `init_schema` | system | service | — | none | none | — |
| **live-only:** `consent_given_at`, `consent_version` | **claimed** consent columns on farmers | PII-consent | **no committed SQL, no src write** (A-absence; live existence class D per r292) | W: **none found** · R: **none found** | — | unverified | none | none | **authority unresolved vs `consent_log`** (R301 §2.8) |

## B. `farmers` — geo & agronomic profile (subject: farmer)

| Field | Purpose | Sens | Lineage | Writers → Readers | Principals/Actions | DB enforcement | Audit | Retention | Rights surface |
|---|---|---|---|---|---|---|---|---|---|
| `farmers.lat`,`lng`,`location` | farm location | PII-geo | `init_schema` | W: `onboard` · R: `pub/farms` (fuzzed), store location fetch | service; anon R fuzzed | world-read class | none | none | disclose:fuzzed public farms |
| `farmers.plot_boundary` | farm polygon | PII-geo | oob `8.1` (live lineage); canonical `20260818100000` | W: onboard-class routes · R: admin | service | world-read class | none | none | — |
| `farmers.area_acres`,`farm_size_acres` | farm size (GPS bounding box, 28.0 comment) | PII-geo-deriv | `init_schema` / oob `28.0` | W: `onboard` · R: admin | service | world-read class | none | none | — |
| `farmers.crop_preferences`,`crops`,`primary_crop`,`planting_dates` | agronomic profile | behavioral | `init_schema`/`20260818100000` | W: `onboard`, `ai/farm-update:20` · R: `context`, arbiter | service | world-read class | none | none | — |
| `farmers.cluster_id` | neighborhood grouping | deriv | `20260818100000` | W: service cron · R: cluster routes | service | — | none | none | — |

## C. `farmers` — financial & statutory (subject: farmer; the money-lane PII)

| Field | Purpose | Sens | Lineage | Writers → Readers | Principals/Actions | DB enforcement | Audit | Retention | Rights surface |
|---|---|---|---|---|---|---|---|---|---|
| `farmers.payout_upi` (+`payout_upi_id`), `payout_upi_pending`, `payout_upi_change_requested_at` | payout destination; 24h cooling on change (`20260812100004`) | PII-fin | `init_schema`/`20260818100002`/`20260812100004` | W: `payout-setup:118` (caller-supplied farmerId path!), `cron/activate-payout-upi:29` · R: payout crons | service W; auth:F intended (wrong-key defect F-04) | world-read class + F-01 grant surface | none | none | correct:via payout-setup only |
| `farmers.bank_account_number`, `bank_ifsc_code` | legacy bank details | PII-fin | `20260818100002` | W: — (superseded) · R: — (superseded by `_encrypted` pair) | — | **plaintext columns remain in chain** (r299 F-02 class; live presence D) | none | none | erase:— |
| `farmers.bank_account_number_encrypted`, `bank_ifsc_encrypted`, `bank_fields_key_version` | encrypted bank details | PII-fin | `20260825000005_encrypt_bank_fields.sql` | W/R: payout flows via service | service | app-level encryption; key mgmt unverified (E) | none | none | export:— |
| `farmers.pan_number`, `pan_verified_at` | statutory TCS identity | PII-statutory | `20260823000000_payouts_and_tax_compliance.sql` | W: `payout-setup` · R: TCS calc, admin | service | world-read class (F-02 exposure set) | none | none | erase:— · export:— |
| `farmers.cumulative_turnover` | TCS threshold tracking | PII-fin-deriv | `20260823000000` | W: settle_payout_tcs RPC · R: tax flows | service/CRON | — | none | none | correct:— (derived, no dispute path) |
| `farmers.payout_kyc_status` | KYC gate for payouts | PII-fin-deriv | `20260818100002` | W: **`admin-vfy.tsx:58,85,143,160` browser-side** (F-01), `payout-setup` · R: payout gate | ADMIN-PW W (**client-writable, F-01 P0**); auth:F R | permissive UPDATE policy + grants (F-01) | **none** (O-5: no per-human actor) | none | appeal:**no KYC appeal path** |

## D. `farmers` — trust, verification & preferences

| Field | Purpose | Sens | Lineage | Writers → Readers | Principals/Actions | DB enforcement | Audit | Retention | Rights surface |
|---|---|---|---|---|---|---|---|---|---|
| `farmers.is_verified` | verification flag | trust | `init_schema` (+`20260818100000`) | W: `admin-vfy.tsx` browser (verification decision) · R: store/arbiter flows | ADMIN-PW W | world-read class | none | none | appeal:— (verification evidence sufficiency = human gate, R301 §5 table) |
| `farmers.trust_score` | reputation input | trust-deriv | `init_schema` | W: trust RPCs (`20260814000003`) · R: trust routes | service | world-read class | none | none | **appeal:— (trust inputs/appeal = counsel+owner decision)** |
| `farmers.onboarding_completed`,`auto_list_products` | workflow prefs | pref | `init_schema`/`20260818100000`/oob `28.0` | W: `onboard` · R: `context` | service | — | none | none | — |
| `farmers.payout_digest_opt_out` | notification opt-out | pref | `20260915000000_payout_digest_log.sql:62` | W: digest flows · R: `cron/payout-digest` | service/CRON | — | none | none | correct:opt-out exists (digest only) |
| **live-only:** `reputation_level`, `total_scans`, `average_purity_score`, `order_completion_rate`, `streak_days` | reputation/telemetry (r292 inventory) | trust-deriv | **no committed SQL, no src write found** (A-absence; live D) | — | — | UNVERIFIED | none | none | publish decision expressly NOT approved (R301 §3) |

## E. Consent representation (subject: farmer)

| Field | Purpose | Sens | Lineage | Writers → Readers | Principals | DB enforcement | Audit | Retention | Rights surface |
|---|---|---|---|---|---|---|---|---|---|
| `consent_log` (10 cols: `user_id`,`consent_type`,`consent_text_version`,`consented_at`,`withdrawn_at`,`ip_address`,`user_agent`,`date_of_birth`,`metadata`,…) | consent evidence record | PII-consent | `20260825000007_consent_log.sql` | W: `onboard:291,315` (**fail-closed**: insert precedes farmer row) · R: **no reader route found** (evidence never surfaced to user/admin) | service W | RLS: owner SELECT / service ALL (`20260825000007`) | none | none | **withdrawal column exists but no withdraw route found** · export:— |
| `farmers.consent_given_at`/`consent_version` | duplicate representation | PII-consent | live-only (above) | none found | — | UNVERIFIED | — | — | **reconcile before FDATG policy work** (R301 §2.8; candidate small package) |

## F. `customers` PII (subject: customer)

| Field | Purpose | Sens | Lineage | Writers → Readers | Principals | DB enforcement | Audit | Retention | Rights surface |
|---|---|---|---|---|---|---|---|---|---|
| `customers.phone_number`/`phone` | customer contact/lookup | PII-direct | `init_schema` (+`20260818100004` backfill, `20260825000012`) | W: `admin/cust:116` · R: `orders/track` (phone-only lookup, anon), `sunday-blast`, sim cron | service W; anon R via track | canonical: owner SELECT + service ALL (`20260825000000`); **live: unmapped authenticated principal read 55/55 (D, r244)** | none | none | erase:— · export:— |
| `customers.full_name`,`address`,`area`,`email` | order contact/delivery | PII-direct | `init_schema` | W: `admin/cust`, `admin/cust-dash.tsx:108` (browser) · R: order flows | ADMIN-PW/service | as above | none | none | correct:— |
| `customers.loyalty_points`,`total_spent`,`total_orders` | commercial stats | deriv | `init_schema` | W: admin/checkout flows · R: dashboards | ADMIN-PW/service | as above | none | none | — |

## G. AI-input & behavioral data (subject: farmer)

| Field | Purpose | Sens | Lineage | Writers → Readers | Principals | DB enforcement | Audit | Retention | Rights surface |
|---|---|---|---|---|---|---|---|---|---|
| `scan_sessions.image_urls`, `ai_result`, `scan_type`,`status` | produce-scan images + AI verdict | PII-media/behavioral | `init_schema` | W: `arbiter:46` · R: arbiter/ai flows | auth:F (guarded) + service | RLS present (3 policies) | none | **none** (media retention only via `retention` cron for `advisory_logs`/`products.verification_images`) | erase:— · export:— |
| `advisory_logs` (5 canonical cols) + **live-only `recovery_timeline` JSONB** | advisory conversation log; recovery steps carry `image_url`/`voice_note_url` (retention-cron evidence) | PII-media/behavioral | `init_schema`; `recovery_timeline` **in no committed SQL** (A-absence; live D) | W: `cron/simulate-tick:181` (sim), `companion/chat` · R: `retention:96,127` (strips media keys), admin sim state | service/CRON | RLS: owner SELECT + service ALL USING(true) | none | **partial**: `retention` cron strips image/voice URLs from `recovery_timeline` + deletes orphaned `farm-media` objects; **DB rows never deleted** (route header) | erase:media-URL strip only · export:— |
| `disease_detections` (8 cols incl. `farmer_id`,`disease_name`,`severity`,`recommendation`,`confidence`,`scan_session_id`) | diagnosis history | PII-health-adjacent | `init_schema` (canonical only) | W: `diagnose:257`, `detections/log`, `cron/simulation:66` · R: `ai/farm-update:26`, `ai/synthesis:72,154`, `cron/followup:68` | auth:F + service + CRON | RLS present (5 policies incl. service USING(true)) | none | none | erase:— · export:— · **AI-advice appeal:—** |
| `field_observations` | field notes from UI FAB | behavioral | **no committed DDL** (A-absence) | W: `components/layout/field-reporter-fab.tsx:56,100` (browser component; client type unverified) | browser write (E) | UNVERIFIED | none | none | — |
| `training_data_lake` | **AI training feedback**: `image_url`, teacher/corrected labels, `source_type`('real' weight 5×), HITL `pending_review` (`lib/ai/training-data.ts:30-60`) | PII-media/AI-training | **no committed DDL** (A-absence; live D) | W: `train-data:52,177` · R: `train-data:87` (select), `:139` (update) | service | UNVERIFIED | none | none | **consent basis for training use UNVERIFIED; R301 §3 bars AI-training use of provenance-rows** |

## H. Money & transaction records (subject: farmer + customer)

| Field | Purpose | Sens | Lineage | Writers → Readers | Principals | DB enforcement | Audit | Retention | Rights surface |
|---|---|---|---|---|---|---|---|---|---|
| `orders.customer_name`,`customer_phone`,`customer_address`,`request_ip` | order contact snapshot + anti-fraud IP | PII-direct | `init_schema` | W: `process_checkout` (auth path) / `process_guest_checkout` (guest COD, service) RPCs from `features/checkout/order-persister.ts:60,82` — idempotency **optional** upstream (O-6) · R: farmer order views, admin, `order-persister:123` re-read | service W (guest) + user-JWT RPC (auth); auth:F R | **no policies in canonical chain** (orders: 0) — reliance on RPC/route guards (F-02 class) | `order_status_history` (status trail, not per-human) | none | erase:— · export:— |
| `escrow_ledger` (11 cols) | COD escrow/refund queue | PII-fin-deriv | `20260805000007` (+WO-D `20261103000001`) | W: `webhook:122`, `cancel:104`, `admin/refund:128`, crons · R: reconciliation crons | service/CRON | RLS: `service_role_all_escrow` ALL USING(true) only (`20260825000000`) | — | none | dispute:**`disputes` table exists (12 cols, 0 canonical policies)** |
| `payouts` (10 cols incl. `farmer_id`,`amount`,`razorpay_payout_id`,`error_message`) | farmer payout ledger | PII-fin | `20260823000000` | W: `cron/payout:159`, `admin/payouts/review:79` · R: admin review, refund flows | service/CRON/ADMIN-PW | RLS: service ALL USING(true) only | none | none | **HELD payout ageing unmonitored (O-4)** · appeal:— |
| `wallets`/`wallet_transactions`/`wallet_ledgers` | customer wallet money | PII-fin | `20260811000000`/`20260818100002` | W/R: wallet RPCs (`process_checkout` etc.) | service via RPC | service USING(true) policies | — | none | — |

## I. Device, notification & household (subject: farmer + family)

| Field | Purpose | Sens | Lineage | Writers → Readers | Principals | DB enforcement | Audit | Retention | Rights surface |
|---|---|---|---|---|---|---|---|---|---|
| `fcm_tokens` (`token`,`platform`,`user_id`,`last_seen_at`) | push notification target | credential-device | `20260914000000` | W: `sync_fcm_token` RPC · R/D: `notif:82,127` | auth (owner-scoped INSERT/SELECT/UPDATE/DELETE policies — the strongest per-user enforcement in the census) | RLS owner-scoped (4/4 row ops) | none | none | delete:token delete exists (logout) — **best-in-repo rights surface** |
| `farmer_notifications` (`title`,`message`,`type`,`is_read`) | farmer inbox | PII-direct | `init_schema` | W: `cron/update-prices:140` · R: `farmer/page.tsx:99` · U: `components/farmer/notification-inbox.tsx:23` | service/CRON W; auth:F R/U | 3 policies | none | none | — |
| `family_members` (`name`,`phone_number`,`role`,`can_withdraw`,…) | household delegation | PII-direct | `20260810000001` | **no direct route writers found** (dormant, class B) | — | 1 policy | none | none | — |
| `voice_signatures` (`authorized_speaker_name`,`voice_clone_model`,`watermark_frequency_hz`) | voice biometrics | PII-biometric | `20260805000008` (+encrypt `20260825000006`) | R: `intelligence/voice/verify:49` · W: — (enrollment path dormant) | service | 2 policies; encrypted key store | none | none | **biometric erase:— (DPDP §8-class sensitive; counsel)** |

## J. AI / third-party processing flows (cross-border; all class A code reads, legal class UNVERIFIED)

| Flow | Data disclosed | Processor & route | Safeguards evidenced | Gaps |
|---|---|---|---|---|
| `diagnose` Tier 1 | up to 4 base64 produce images + voice note + soil/crop context + **rounded GPS** | Google Gemini 1.5 Flash (US), `generativelanguage` API (`diagnose:23,159`) | `stripPIIForAI`/`sanitizeContextForAI`/`roundGPSCoordinate` (A-3 fix: name→"Farmer", phone redact, Aadhaar/PAN regex, GPS rounding); `requireFarmerSession`; rate limit | processor contract/DPA, retention at processor, purpose notice: **UNVERIFIED** |
| `diagnose` Tier 2 | same, after Tier-1 failure | Anthropic Claude (US) (`directAnthropicFetch`, `diagnose:194`) | same stripper | same |
| `diagnose` Tier 3 | none leaves server | local wisdom (`getLocalHealingAdvice`) | — | — |
| **Historical note (A-3 comment, `diagnose:2-4`)** | DeepSeek/Qwen (CN providers) **previously received farmer PII** | removed | — | route comment labels it "DPDP Sec 12 violation" — **mis-cite** (cross-border is §16 per R301 §2.10); legal labeling needs counsel |
| `hybrid_rag_search`/`match_knowledge`/embeddings | query text to vector search | in-DB pgvector (local) | — | embeddings derived from farmer queries: retention/derivation UNVERIFIED |
| Training loop | `image_url` + labels → `training_data_lake` (`train-data:52`) | intended "DeepSeek student model" fine-tune (comment, `train-data:31-33`) | HITL `pending_review` gate | **'real' Narpala data weighted 5× — consent basis for training use UNVERIFIED; table DDL uncommitted** |

## K. Public disclosure surfaces (anon-readable)

| Surface | Fields disclosed | Masking | Evidence |
|---|---|---|---|
| `pub/products` | product catalog + `arbiter_decisions.metadata` (ndmi/nitrogen), `locationVerified` boolean | **raw GPS removed** (FEATURE #7 fix, `pub/products:254-258`); no provenance filter (no `is_synthetic` column exists) | `pub/products:196,225,254` |
| `pub/farms` | farm list, masked name, fuzzed geo | name→initial+`***`, geo fuzzed (`pub/farms:50`) | class A |
| `pub/trace` | decision trace incl. **unmasked farmer name** + "Sovereign Farmer" fabricated fallback | **none — N-GEM-3, bounded privacy defect** | `pub/trace:60` |
| `farmers` table itself | whole-table SELECT | **`USING(true)` "Enable read for all" (oob `8.1:22-23`) → anon reads 36/36 incl. bank/PAN columns (F-02 P0; r244 simulation)** | class A (source) + D (live probe) |
| **live-only `farmer_profiles` table** | unknown columns | **none — 30/30 rows anon-readable per r292 probe (D); table exists in NO committed SQL (A-absence)** | UNVERIFIED — needs live catalog dump |

## L. Ops & audit surfaces (subject: mixed)

| Surface | Content | Lineage | Writers | Per-human audit? | Retention |
|---|---|---|---|---|---|
| `llm_usage_events` (9 cols) | model, tokens, cost, `user_id` | `20260825000010` | service (`lib/ai/*`) | no (usage, not attribution) | none |
| `proxy_audit_log`,`cron_runs`,`notification_failures`,`order_status_history` | machine action trails | canonical | service/CRON | **no — actor is always service or shared ADMIN-PW (O-5)** | none codified |
| `system_logs`,`admin_overrides`,`trust_ledger`,`loyalty_ledger`,`intelligence_logs`,`mosaic_audit_logs`,`price_adjustment_log` | app-defined audit inserts | **no committed DDL (A-absence)** | `logs:45`, `supabase-override-store:7`, `piml-audit:113`, refund route, distiller | no | none |

---

## M. Live-only / UNVERIFIED inventory (consolidated — the authority gap R301 §2.8 requires reconciling)

1. **Live-only table `farmer_profiles`** — zero committed DDL; 30/30 anon-readable (D). 
2. **Live-only farmer columns** (r292/r297 inventory, D): `consent_given_at`, `consent_version`, `reputation_level`, `total_scans`, `average_purity_score`, `order_completion_rate`, `streak_days` (+ `user_id` partial-unique-index variant; `name_telugu` dual-origin). 
3. **Live-only `advisory_logs.recovery_timeline`** (evidenced by `retention` cron code). 
4. **App-written tables with no committed DDL** (A-absence each): `training_data_lake`, `field_observations`, `shield_alerts`, `weekly_orders`, `intelligence_logs`, `system_logs`, `admin_overrides`, `trust_ledger`, `loyalty_ledger`, `price_adjustment_log`, `pulse_report_cache`, `ai_security_policies`, `neighborhood_clusters`, `historical_weather`, `embedding_index_status`, `mosaic_audit_logs`. 
5. **Live policy set** diverges from both trees (four lineages, name-fossils, live-only policies — r297); a `pg_policies`+ACL dump is the FDATG prerequisite for any enforcement column becoming class A.

## N. Cross-cutting rights-surface summary (the governance headline)

- **Correction (edit vs correct):** farmer self-service correction exists **only** for payout-setup/onboard inputs; no correction path for name/phone/DOB post-onboard; no "correction vs edit" distinction with audit (nothing distinguishes a typo fix from a dispute-driven correction). 
- **Erasure:** **no endpoint, no cascade, no runbook** (I-5/F-2; R301 §2.10: readiness gap, commencement 13-May-2027). Closest artifact: media-URL stripping in `retention` cron (advisory media only). 
- **Export/data portability:** **none found** (no route returns a farmer's own data bundle). 
- **Disclosure:** three anon surfaces (K above); one unmasked (trace). 
- **Retention:** only `advisory_logs` media + orphaned Storage objects have a codified trim; every farmer PII class (phone, DOB, bank, PAN, GPS, detections, orders) has **no retention rule**; the "180-day" figure is uncodified. 
- **Grievance/appeal:** `support_tickets` (8 cols) + `disputes` (12 cols) exist as structures; no farmer-facing appeal path for KYC/verification/trust-score decisions; SLA escalation is cron-side only. 
- **Audit:** zero per-human attribution anywhere (shared `ADMIN_PASSWORD_HASH`, service-role writes; O-5). 
- **Provenance:** no synthetic/UNKNOWN row flag exists in schema (I-2/I-6); R301 §3 constraints are currently unenforceable at the data layer.

## O. Human/counsel decision queue (unchanged from R301 §5, now field-linked)

Consent text & `consent_log`↔farmers-columns authority (§E) · erasure scope (§N) · KYC evidence sufficiency + appeal (§C/D) · trust/reputation inputs + appeal (§D) · AI cross-border basis + processor contracts (§J) · shared-device consent (§I household) · Telugu notice adequacy (§A name_telugu surfaces) · provenance-row disposition (§N) · public-field whitelist (§K). Each requires the named human role; AI review is not legal advice or farmer validation.

## P. Method, repro, boundary

Repro (read-only): checkout `a4a0d08`; run the census script (SQL lineage parse + `.from('/')`/`.rpc('')` walk + policy/grant census); outputs `fdatg-census.json` (retained in Z sandbox; not committed — R301 authorizes issue-comment documentation only). Known parser limits: statement-level regex parse (comment-stripped); views/RPC-internal table access counted separately via the RPC call census (34 RPCs); dynamic `.from(<var>)` would be missed — spot-check found only the Storage bucket helper (`lib/supabase.ts:177`) and test mocks. **Boundary:** read-only throughout; no code/migration/DB/data/production change; no live probes; nothing herein approves policy. **Next per R301:** Gemini's one bounded challenge on farmer-rights/notice/AI-reuse/appeal/Telugu/low-connectivity omissions, then counsel + owner decisions.

---

## 2. Unresolved human decisions (R304-endorsed queue — none resolvable by AI)

| # | Decision | Required humans | Source |
|---|---|---|---|
| 1 | Traceability disclosure opt-in scope (name + area + diagnosis + purity score + images + voice notes) | Chair / owner | L1-C2, R304 #1 |
| 2 | Groq voice consent text + processor contract + retention + region + lawful basis | Qualified Indian privacy counsel (+ owner) | L2-C1, R304 #2 |
| 3 | Disease-detection cross-border consent adequacy (pre-DPDP-commencement consent version) | Counsel | L2-C2 |
| 4 | `consent_log` vs live-only `farmers.consent_given_at`/`consent_version` authority | Chair only (live `pg_proc`/trigger audit) | L2-C3, R304 #5 |
| 5 | Agronomist escalation-gate design and approval authority | Owner + human Agronomist | L3-C2, R304 #3 |
| 6 | Farmer-rights appeal mechanism (KYC / trust-score / data-rights disputes) | Owner + farmer representative | L4-C1/L4-C2 |
| 7 | Telugu consent-text adequacy and availability | Native Telugu speaker (+ counsel) | L5-C1/L5-C3 |
| 8 | Shared-device identity/consent policy | Owner + farmer representative + field study | L5-C2 |
| 9 | Erasure vs statutory financial-record retention (TDS 7-year tension) | Counsel + owner | L1-C3 |

## 3. Annex, method and boundary

- **v1 annex:** `r301-fdatg-matrix-v1-annex.md` preserves the v1 matrix (A–H, per-field farmers table) **verbatim** from `dc8da5b`. It remains the per-field annex of record; nothing in it is erased or rewritten. Git history additionally preserves the original at `dc8da5b`.
- **Method:** consolidation executed by Z (verifier seat) under R304 §4 authorization in a single run (single-dispatch guard: remote branch pre-checked absent; no prior receipt for this work order on #103). Sources: the six artifacts in §0.1, all read via the GitHub API this run; v2 body byte-faithful; v1 body from the committed git blob.
- **Boundary (R304 §1/§6):** docs-only. No code, migrations, grants, RLS, database changes, production writes, PR merges or deployments. Source inspection is not an integration test, not live-database verification, and not farmer UAT. This record is not an approval of any kind.
