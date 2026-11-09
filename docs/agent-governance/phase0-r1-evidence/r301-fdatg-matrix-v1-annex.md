<!--
  R304 §4 annex designation (added 2026-11-09 by the R304 docs-only sync; NOT part of the
  original v1 document, which begins at the title below and is preserved verbatim).
  Status: HISTORICAL / PER-FIELD ANNEX. The authoritative FDATG matrix record is
  r301-fdatg-matrix.md (v2 as amended by R302/R304). This v1 document is retained
  without modification for per-field reference and history.
-->

# Z r301 — FDATG field-level authority matrix (design/inventory phase, per R301)

**Dispatch:** GPT Chair R301 (#103 comment 6725455668) + #151 cross-link 6725459115: produce the machine-derived field-level authority matrix; link every row to source migration and actual writer/reader; mark live-only columns and AI/third-party flows UNVERIFIED; no policy ratification, no schema invention, no implementation.
**Method:** machine census at pinned `a4a0d08ecd253e103c412325aa8a7fe1fc31e8f3` — parsed both SQL trees (63 canonical / 25 out-of-band CREATE-bearing tables), all `.from('<t>')`/`.rpc('<f>')` sites under `apps/os-gateway/src` (62 app-touched tables, 34 RPCs), Storage refs, 18 cron routes (`scripts/r301_fdatg_matrix.py`; census JSON committed with this round). Semantic columns (subject/purpose/sensitivity/lifecycle) are Z-curated from prior verified rounds (r297/r299/r300) — every live-side claim is **quoted from Chair/owner-verified probes, not re-probed this round** (no live access authorized).
**Scope discipline:** this is an inventory of what the code says, not a statement about the live database except where a live census is explicitly quoted. Legal classifications are UNVERIFIED until counsel validates (R301 legal corrections applied: DPDP §12 = correction/erasure; §13 = grievance; phased commencement 13-May-2027; §16 = transfers outside India).

## A. `farmers` — field-level (39 canonical-declared + 9 live-side columns; 48 rows)

Lifecycle attributes for the whole table (deviations noted per-row in flags):
- **Edit vs correction:** no distinct correction/amendment path found (grep `correct|amend|rectif` → none in API tree); edits ride the same UPDATE/upsert paths as creation, several with the wrong key (I-3) or discarded errors (onboard:283). **Verification evidence:** `is_verified`/`pan_verified_at` are bare assertions — no evidence-artifact table/column/Storage path found; admin verification UI (`admin/farmer-verification.tsx`) writes booleans directly from the browser (also a R301-#144 Phase-4 pre-migration item).
- **Audit:** NO `admin_actions` table exists in either SQL tree (machine census) — admin farmer writes/verification are unattributed (O-5); `consent_log` covers consent events only; `proxy_audit_log` exists (gateway-level).
- **Retention:** `cron/data-retention` covers `advisory_logs` + unreferenced `farm-media` objects only; its header states it does NOT delete DB rows — farmer PII/bank/PAN/geo: **no retention rule defined** (R301 P1-13).
- **Disclosure:** public/trace returns unmasked farmer name (N-GEM-3, r300-verified incl. "Sovereign Farmer" fallback); public/farms masks initial + fuzzes lat/lng; world-read policy class F-02 otherwise.
- **Export:** no data-export route found. **Deletion:** no right-to-erasure endpoint found (F-2; R301 P1-10: readiness gap — DPDP §12, phased commencement 13-May-2027 per R301 legal correction). **Appeal:** no grievance/appeal route or table found (r299 lens 2 = E).

| column | source (provenance) | subject / purpose | sensitivity | principals: writers | principals: readers | DB enforcement | flags / gates |
|---|---|---|---|---|---|---|---|
| `id` | init_schema 20260730 | farmer row surrogate PK; child-FK anchor (products/orders/plots/notifications/arbiter) | IDENTIFIER | otp/verify:94 upsert (id=userId collapse → N-GEM-1 silent duplicate); onboard:343 upsert | 25 select sites incl. wrong-key context:19, payout-setup:80/116 (I-3/R301 P0-4) | PK; no client-facing policy in trees | R301 P0-1: remains surrogate PK, never an Auth UID; dual-key routes in acceptance suite |
| `user_id` | init_schema 20260730; LIVE-PROVENANCE-UNCOMMITTED (r297: live partial-UNIQUE index matches no committed file) | Auth UID ↔ farmer binding | IDENTIFIER | onboard:283 legacy bind (error discarded, r297) | farmer/orders:30, products:34 (correct-key routes) | none client-facing | LIVE 36/36 NULL (quoted r297/r292, not re-probed); binding gated by #145 human gates (R301 §3) |
| `phone` | init 20260730; 8.1:22-23 world-read context | login identity resolver + OTP target | DIRECT-PII | otp/verify upsert; onboard | onboard, order flows, track lookup | UNIQUE in canonical chain (r300); format fragmentation bare-10 vs E.164 → silent duplicate rows (N-GEM-1) | no phone-only bind/auto-backfill (R301 §3); recycle/deprovision path absent (Gemini I-5) |
| `name` | init 20260730 | display name | DIRECT-PII | otp/verify; onboard | public/trace UNMASKED (N-GEM-3, r300-verified); public/farms masked-initial; store joins | world-read class (F-02) | masking decision pending (R301 P1-9) |
| `name_telugu` | init 20260730 declares; live value from manual DDL (r297) | Telugu display name | DIRECT-PII | no committed writer | no committed reader (farmer/context selects wrong name `name_te` — r297 drift) | none | LIVE-PROVENANCE-UNCOMMITTED; Telugu UI adequacy = human gate |
| `language` | init 20260730 | UI language preference | LOW | onboard | layout.tsx:48 | world-read class (F-02) | — |
| `date_of_birth` | 20260825000008 | age/identity attribute | DIRECT-PII | onboard writes; consent_log:291 stores copy | — | none client-facing | reported ABSENT live (r297) → onboard 500 risk; retention/counsel gate (R301 P1-10/13) |
| `farm_name` | init 20260730 | farm display | LOW | no committed writer | farmer/context selects (drift) | world-read class | reported ABSENT live (r297) |
| `lat` | init 20260730 | farm geolocation | DIRECT-PII (location) | onboard; simulation seed (fabricated GPS, 34.0) | public/farms (fuzzed); store page join | world-read class (F-02) | fuzzing present on public path; raw value world-readable per F-02 |
| `lng` | init 20260730 | farm geolocation | DIRECT-PII (location) | as lat | as lat | world-read class | as lat |
| `location` | init 20260730 | location label | DIRECT-PII (location) | onboard | store/public joins | world-read class | — |
| `area_acres` | init 20260730 | farm size | LOW-MED | onboard | context | world-read class | — |
| `plot_boundary` | 20260818100000 | land parcel geometry | DIRECT-PII (land records) | no committed app writer found | no committed reader found | world-read class (F-02) | no retention/deletion defined; counsel gate |
| `crops` | 20260818100000 | grown crops | MED (business) | onboard; ai/farm-update:20 reads | context; AI prompts | world-read class | AI/third-party flow UNVERIFIED (R301 P1-11) |
| `crop_preferences` | init 20260730 | agronomy prefs | MED | onboard | context | world-read class | — |
| `primary_crop` | 20260818100000 | main crop | MED | onboard | context | world-read class | — |
| `planting_dates` | init 20260730; oob 13.0/15.0/16.0 variants | agronomy schedule | MED | onboard; simulation | context; advisory AI | world-read class | AI flow UNVERIFIED |
| `auto_list_products` | init 20260730; oob 16.0 | lifecycle automation flag | LOW | onboard | product lifecycle | world-read class | — |
| `cluster_id` | 20260818100000; oob 41.0 | tenancy/cluster grouping | MED | no committed writer | cluster features | world-read class | — |
| `is_verified` | init 20260730 + 20260818100000 ALTER | verification assertion | HIGH (trust) | admin/farmer-verification.tsx:58-160 (browser writes); otp/verify:94 upsert | admin UI, verify route | world-read class | reported ABSENT live (r297) → writes silently no-op (PGRST204-class); verification evidence artifact: NONE found |
| `trust_score` | init 20260730 | reputation composite | HIGH (reputation) | no committed writer | no committed reader found | world-read class | reported ABSENT live (r297); publish inputs = human gate (R301 #144-7) |
| `onboarding_completed` | 20260818100000; oob 28.0 | lifecycle flag | LOW | onboard | context | world-read class | — |
| `onboarded_at` | init 20260730 | lifecycle timestamp | LOW | no committed writer | — | — | reported ABSENT live (r297) |
| `created_at` | init 20260730 | row metadata | LOW | otp/verify:94 upsert attempts | — | — | reported ABSENT live (r297) → provisioning write fails (r297) |
| `updated_at` | init 20260730 + 20260818100000; oob 8.1/15.0 | row metadata | LOW | UPDATE paths | — | — | — |
| `payout_upi` | init 20260730 | legacy UPI field | FINANCIAL-PII | no committed writer | payout paths | world-read class | — |
| `payout_upi_id` | 20260818100002; oob 47.0 | payout UPI VPA | FINANCIAL-PII | payout-setup (wrong key, I-3); cron/activate-payout-upi:29 (F-07 gaps) | payout cron; digest | world-read class + F-01-adjacent | UPI cooling governing fields below; change = fraud vector if client-writable |
| `payout_upi_pending` | 20260812100004 | UPI cooling state | FINANCIAL | cooling flow | cron | world-read class | — |
| `payout_upi_change_requested_at` | 20260812100004 | cooling timestamp | FINANCIAL | cooling flow | cron | world-read class | — |
| `payout_kyc_status` | 20260818100002; oob 47.0 | payout KYC gate state | HIGH (fraud control) | CLIENT-WRITABLE: permissive UPDATE policy + grants, zero triggers (F-01 P0) | payout cron gate | F-01: client-writable (P0, R301 §2-7) | no admin evidence artifact; acceptance-suite item |
| `bank_account_number` | 20260818100002; oob 47.0 | bank account (plaintext) | DIRECT-PII FINANCIAL | payout-setup path (r299 custody review: plaintext write path in payout candidate) | payout cron | world-read class (F-02 includes plaintext bank/PAN) | encryption variants exist (below); plaintext columns still declared; retention none |
| `bank_ifsc_code` | 20260818100002; oob 47.0 | bank IFSC (plaintext) | DIRECT-PII FINANCIAL | as above | payout cron | world-read class | as above |
| `bank_account_number_encrypted` | 20260825000005 | encrypted bank acct | DIRECT-PII FINANCIAL | encryption migration path | payout | world-read class | key custody (`bank_fields_key_version`) UNVERIFIED |
| `bank_ifsc_encrypted` | 20260825000005 | encrypted IFSC | DIRECT-PII FINANCIAL | as above | payout | world-read class | as above |
| `bank_fields_key_version` | 20260825000005 | envelope key version | SECRET-ADJACENT | migration | decrypt path | — | key management UNVERIFIED (no KMS doc in repo) |
| `pan_number` | 20260823000000 | PAN (tax ID, plaintext) | DIRECT-PII (statutory) | payout-setup/onboard path | TCS/tax flow | world-read class (F-02) | masking/retention = counsel gate; no tokenization |
| `pan_verified_at` | 20260823000000 | PAN verification timestamp | MED | verification flow | tax flow | world-read class | verification evidence artifact: NONE found |
| `cumulative_turnover` | 20260823000000 | TCS turnover aggregate | FINANCIAL | order/payout flows | TCS remittance | world-read class | — |
| `payout_digest_opt_out` | 20260915000000 | comms preference | LOW | digest flow | cron/payout-digest | world-read class | — |
| `consent_given_at` | LIVE-ONLY (no committed SQL; r297 census) | consent timestamp on farmers | HIGH (legal) | no committed writer | no committed reader | unknown (live) | UNRESOLVED authority vs consent_log (R301 P1-8); reconciliation = #151 design item |
| `consent_version` | LIVE-ONLY (no committed SQL) | consent text version on farmers | HIGH (legal) | no committed writer | no committed reader | unknown (live) | same as consent_given_at |
| `reputation_level` | LIVE-ONLY (no committed SQL) | reputation tier | HIGH (reputation) | no committed writer | no committed reader | unknown (live) | UNVERIFIED; do-not-publish without owner+privacy decision |
| `total_scans` | LIVE-ONLY (no committed SQL) | scan count aggregate | MED (derived) | no committed writer | no committed reader | unknown (live) | UNVERIFIED |
| `average_purity_score` | LIVE-ONLY (no committed SQL) | quality aggregate | HIGH (reputation) | no committed writer | no committed reader | unknown (live) | UNVERIFIED; publish gate |
| `order_completion_rate` | LIVE-ONLY (no committed SQL) | performance aggregate | HIGH (reputation) | no committed writer | no committed reader | unknown (live) | UNVERIFIED; publish gate |
| `streak_days` | LIVE-ONLY (no committed SQL) | engagement aggregate | MED | no committed writer | no committed reader | unknown (live) | UNVERIFIED; publish gate |

## B. Consent & identity surfaces

**`consent_log`** (10 cols, field-level) — the committed consent representation:

| column | source | subject/purpose | sensitivity | writers | readers | DB enforcement | flags |
|---|---|---|---|---|---|---|---|
| id | 20260825000007 | consent event PK | IDENTIFIER | onboard:291/315 (service, fail-closed) | — | RLS: owner_reads_consent (SELECT, authenticated); service_role_all_consent | append-only intent; no tamper trigger found |
| user_id | 20260825000007 | consenting principal | IDENTIFIER | onboard | owner read | owner policy | — |
| consent_type | 20260825000007 | consent purpose key | HIGH (legal) | onboard | owner read | — | CHECK allows data_processing_v1.0 class values; actual UI notices UNVERIFIED (R301 P1-11) |
| consent_text_version | 20260825000007 | text version consented | HIGH (legal) | onboard | owner read | — | text artifacts not in repo (UNVERIFIED) |
| consented_at | 20260825000007 | timestamp | MED | onboard | owner read | — | — |
| date_of_birth | 20260825000007 | DOB copy at consent | DIRECT-PII | onboard | owner read | — | second DOB representation (authority: farmers.DOB vs here — unresolved) |
| ip_address | 20260825000007 | consent proof | DIRECT-PII | onboard | owner read | — | retention none defined |
| user_agent | 20260825000007 | consent proof | LOW-MED | onboard | owner read | — | — |
| metadata | 20260825000007 | extensible proof | UNVERIFIED | onboard | owner read | — | content UNVERIFIED |
| withdrawn_at | 20260825000007 | withdrawal timestamp | HIGH (legal) | no committed writer (no withdrawal route found) | owner read | — | withdrawal flow: NOT FOUND → consent cannot be exercised post-hoc |

**Consent authority gap (R301 P1-8):** the only committed writers are onboard inserts; `farmers.consent_given_at/consent_version` are live-only with no committed writer; `withdrawn_at` has no flow. Which representation is authoritative is UNRESOLVED — design item, not ratifiable today.

**`profiles`** (6 cols, field-level):

| column | source | subject/purpose | sensitivity | writers | readers | DB enforcement | flags |
|---|---|---|---|---|---|---|---|
| id | init 20260730 | profile PK = auth.users.id | IDENTIFIER | auth trigger / otp upsert:121-124 | layout; auth flows | canonical 'Service role' USING(true); oob 23.0 'Public profiles are viewable by everyone' USING(true) | world-readable profiles (F-02 family) |
| role | init 20260730 | principal role | HIGH (authz) | otp/verify:121-124 overwrites from request body (R301 P0-5: role-integrity risk, enum excludes admin); preserve_profile_role trigger guards only auth.uid() IS NOT NULL (r300) | authz checks | column grant + owner policy = F-03 P0 self-elevation class | role change audit: NONE found |
| full_name | init 20260730 | display | DIRECT-PII | auth flows | world (policy above) | USING(true) | — |
| phone | init 20260730 | identifier | DIRECT-PII | auth flows | world | USING(true) | — |
| created_at/updated_at | init 20260730 | metadata | LOW | auth flows | world | USING(true) | — |

## C. Farmer-adjacent tables (column groups; sensitive attributes flagged)

- **customers** — 15 canonical cols (phone+phone_number dual representation, address, email, loyalty, totals); owner_reads_own_customer_row SELECT + service ALL (canonical); oob 54.0 grants authenticated admin CRUD; r297: live FOR-ALL-to-authenticated policy exists in NO committed file (remote-only drift). Guest checkout writes via service RPCs (`process_guest_checkout`). No customer erasure/export path found.
- **orders** — 28 canonical cols incl. customer_name/customer_phone/customer_address/request_ip (PII at order time), razorpay ids, idempotency_key, receipt_token; NO policy in canonical trees; oob: deny_anon + authenticated admin CRUD. 36 selects/9 updates across app; checkout RPCs. Order PII retention: none defined; deletion: cancel flow only (no erasure).
- **order_items** — 9 cols; canonical 2 policies; reads ×5. Table-level.
- **payouts** — 13 cols (amount/net/tcs/retry/error); canonical policy 'Service role manages payouts' USING(true) — service-managed; app: select×2 update×2; cron/payout + settle_payout_tcs RPC. HELD-row ageing unmonitored (Gemini O-4, R301 P1-13).
- **escrow_ledger** — 11 cols; canonical 1 policy; app insert×5 update×5 select×3; release_escrow_for_order RPC. Money-lane audit surface; no external audit export.
- **wallets / wallet_ledgers / wallet_transactions** — 7/6/8 cols; wallets + wallet_transactions carry canonical USING(true) world-read policies (F-02 family); ledger-assert cron exists; retention none.
- **payout_digest_log / tcs_remittance_log** — 11/15 cols; no canonical policies for either (ledger + statutory tax log); digest cron marks sent; retention none defined.
- **farm_plots** — 7 cols (crop_type, acreage); NO policy in either tree; app insert×1 select×1; plot data = land records (DIRECT-PII-adjacent); retention/deletion none.
- **advisory_logs** — 5 cols; owner SELECT + service ALL; the ONLY table with a committed retention path (data-retention cron strips images/voice, deletes old steps). AI-generated content — Agronomist authority gate (r299 lens 3).
- **disease_detections** — 8 cols; multiple service policies + owner SELECT; AI third-party flow: images+GPS → Gemini/Groq (R301 P1-11 UNVERIFIED: notices/basis/contracts/transfer route); retention none.
- **llm_usage_events** — 9 cols (model, tokens, cost, user_id, request_id); owner SELECT + service ALL + canonical USING(true); purpose: AI cost metering; retention none.
- **voice_signatures** — 11 cols incl. symmetric_key(_encrypted), public_key, voice_clone_model, watermark — **biometric/voice-clone material**; single service_role ALL policy; app select×1; HIGH sensitivity; retention/deletion NONE defined — counsel gate (statutory class).
- **fcm_tokens** — 6 cols; owner-scoped CRUD policies (best-practice example); device push tokens = device identifiers; last_seen tracking; deletion via sync_fcm_token cleanup only.
- **api_keys** — 7 cols; canonical 1 policy; app insert/update/select ×1 — key material custody UNVERIFIED; rotate/revoke path not found.
- **family_members** — 12 canonical / 7 oob cols; 1 canonical policy; third-person PII (family data) — consent basis for non-users UNVERIFIED (counsel gate).
- **address_book** — 9 cols; canonical USING(true) world-read (F-02 family); addresses = DIRECT-PII; retention none.
- **farmer_notifications / notification_failures** — 7/7 cols; 2 policies each; comms records; retention none.
- **harvest_logs / scouting_logs / sovereign_plots** — 9/6/5 cols; harvest insert×2 select×2 update×2; scouting unknown×2; agronomy operational data; AI flows adjacent; retention none.
- **intelligence_vault (oob) / intelligence_vault_partitioned (canonical) / knowledge_vault** — 18/9/8 cols; USING(true) on partitioned + knowledge_vault (F-02 family); hybrid_rag_search/match_knowledge RPCs; training_data_lake policy exists with NO committed CREATE TABLE (schema UNVERIFIED) — AI-training eligibility gate (AGENTS: no farmer-data training; enforcement procedural only).
- **cron_runs / webhook_dead_letter / processed_webhooks / checkout_idempotency** — 8/6/4/5 cols; ops telemetry incl. request IPs and payment-event payloads (dead_letter); DLQ: no automated drain (R301 P1-12 corrected: manual runbook exists in docs/chaos/runbook.md §4); retention none defined for any.
- **proxy_audit_log** — 8 cols; canonical USING(true) (world-read audit log — F-02 family); insert×1 (gateway); audit-purpose table itself world-readable.

## D. App-referenced tables with NO committed CREATE TABLE in either tree (schema UNVERIFIED)

App code and/or in-tree policies reference these, but no committed file in either SQL tree creates them — their columns, enforcement and provenance are **UNVERIFIED** (extends the r297 farmers genesis pattern):

`weekly_orders` `shield_alerts` `training_data_lake` `field_observations` `pulse_report_cache` `ai_security_policies` `price_adjustment_log` `historical_weather` `trust_ledger` `loyalty_ledger` `system_logs` `admin_overrides` `mosaic_audit_logs` `intelligence_logs` `neighborhood_clusters` `embedding_index_status` `product_reviews` `saved_addresses` `wishlist_items` `iv_2026_06/07/08 partitions`

Notable: `training_data_lake` carries an in-tree **world-read USING(true) policy** without a committed table definition; `admin_overrides`/`system_logs`/`mosaic_audit_logs`/`intelligence_logs` are write targets with no committed schema — the admin audit-trail gap (O-5) is structural, since **no `admin_actions` table exists in either tree** (machine census).

## E. AI / third-party processing flows (all UNVERIFIED per R301 P1-11)

| flow | data → processor | repo-side artifacts | status |
|---|---|---|---|
| disease-detection | farmer images + GPS → Gemini/Groq | disease_detections rows; llm_usage_events | UNVERIFIED: notices, lawful basis, processor contracts, transfer route, opt-out, minimization (R301 P1-11) |
| companion/chat + advisory | farmer queries → LLM | advisory_logs; llm_usage_events | advisory content authority: no Agronomist enforcement gate (r299 lens 3) |
| intelligence/shield | farmer/risk data → internal scoring | shield_alerts (NO committed CREATE TABLE) | schema + inputs UNVERIFIED |
| ai/farm-update | farm state → LLM summarization | reads farmers:20; writes derived data | purpose/notice UNVERIFIED |
| hybrid_rag_search / match_knowledge RPCs | vector search over knowledge/intelligence vaults | pgvector surfaces | training eligibility gate procedural-only (r299 lens 10) |
| simulation seed 34.0 + cron/simulation | 30 synthetic farmers/products + ticking | farmers/products/orders rows | provenance-compromised rows; no storefront filter found (Gemini I-6, class E) |
| Storage: farm-media (15 refs), scouting (1) | crop/voice/media objects | buckets | bucket-level policies not machine-censused this round — UNVERIFIED (cross-tenant F-10 class carried) |

## F. World-read (F-02 family) machine census

Canonical tree: **33 USING(true) policy rows over 28 table names** (incl. partitions); out-of-band tree: **14**. These counts are predicate/snapshot-dependent (R301 §2-6: do not merge with the earlier 27-policy probe figure). Farmer-impact core: `farmers` (oob 8.1 'Enable read for all'), `profiles` (oob 23.0 public viewable), `wallets`, `wallet_transactions`, `address_book`, `knowledge_vault`, `intelligence_vault_partitioned`, `proxy_audit_log`, plus `training_data_lake` policy-without-table.

## G. Human authority gates (registry; none resolvable by AI — R301 §5 discipline)

| decision | required human | current evidence state |
|---|---|---|
| Consent text adequacy + notice purposes (DPDP §6-family) | Qualified Indian privacy counsel | F-1 corrected by r300: consent_log EXISTS; authority vs live-only farmers.consent_* unresolved (R301 P1-8) |
| Correction/erasure scope & retention rules (DPDP §12; phased 13-May-2027 per R301) | Counsel + owner | No erasure endpoint, no retention rules for farmer PII/bank/PAN/geo |
| Cross-border AI processing basis/notices | Counsel (R301: §16 is transfers-outside-India, not blanket special consent) | Disease-detection flows UNVERIFIED |
| Public field whitelist + reputation/purity/streak publication | Owner + privacy reviewer + product | R301 #144-7; live-only reputation columns UNVERIFIED |
| Synthetic/unknown row disposition (30 AI-named + 6 unknown) | Owner only (R301 §3) | No row-level mapping; quarantine preconditions listed in R301 §3 |
| Verification evidence sufficiency ('verified farmer') | Owner + human Agronomist | No evidence artifact store found |
| Telugu notice adequacy + shared-device + low-connectivity consent | Native Telugu speaker / farmer representative / field study | No artifact in repo (r299 lens 2/9 = E) |
| Trust/reputation inputs + appeal rights | Owner + farmer representative | No appeal mechanism found |

## H. Coverage, limits and provenance

- **Covered:** 63 canonical + 25 out-of-band CREATE-bearing tables; 48-row `farmers` field matrix; consent/profiles field-level; 21 farmer-adjacent table groups; 20 uncommitted-schema references; 7 AI flows; 8 human gates.
- **NOT covered (UNVERIFIED, no authorized channel):** live catalog diffs per-table (only farmers' 36-col live census is quoted, from r297), Storage bucket policies, `auth.*` schema, RLS actual runtime behaviour, remote-only objects (r297: customers FOR-ALL policy exists in no committed file), and all legal classifications.
- **Provenance:** single-orchestrator machine derivation + Z-curated semantics; no subagents this round (matrix is a bounded inventory, per R301 lane definition); census JSON committed at the WO branch for independent re-derivation.
- **Boundary:** read-only; design/inventory only; this matrix ratifies nothing, approves no policy, invents no schema, and claims no live probing.

**Next per R301:** Gemini performs ONE bounded independent challenge (farmer-rights, notice/purpose, AI/third-party reuse, grievance/appeal, Telugu/shared-device, low-connectivity omissions) on this matrix; Chair adjudicates; counsel/human validations remain gates.

---

## Appendix — machine census extracts (verbatim from fdatg-census.json)

### farmers — canonical columns & source files
- `area_acres`: 20260730000000_init_schema.sql
- `auto_list_products`: 20260730000000_init_schema.sql
- `bank_account_number`: 20260818100002_consolidated_financial_ledgers.sql
- `bank_account_number_encrypted`: 20260825000005_encrypt_bank_fields.sql
- `bank_fields_key_version`: 20260825000005_encrypt_bank_fields.sql
- `bank_ifsc_code`: 20260818100002_consolidated_financial_ledgers.sql
- `bank_ifsc_encrypted`: 20260825000005_encrypt_bank_fields.sql
- `cluster_id`: 20260818100000_consolidated_core_entities.sql
- `created_at`: 20260730000000_init_schema.sql
- `crop_preferences`: 20260730000000_init_schema.sql
- `crops`: 20260818100000_consolidated_core_entities.sql
- `cumulative_turnover`: 20260823000000_payouts_and_tax_compliance.sql
- `date_of_birth`: 20260825000008_farmers_dob.sql
- `farm_name`: 20260730000000_init_schema.sql
- `id`: 20260730000000_init_schema.sql
- `is_verified`: 20260730000000_init_schema.sql, 20260818100000_consolidated_core_entities.sql
- `language`: 20260730000000_init_schema.sql
- `lat`: 20260730000000_init_schema.sql
- `lng`: 20260730000000_init_schema.sql
- `location`: 20260730000000_init_schema.sql
- `name`: 20260730000000_init_schema.sql
- `name_telugu`: 20260730000000_init_schema.sql
- `onboarded_at`: 20260730000000_init_schema.sql
- `onboarding_completed`: 20260818100000_consolidated_core_entities.sql
- `pan_number`: 20260823000000_payouts_and_tax_compliance.sql
- `pan_verified_at`: 20260823000000_payouts_and_tax_compliance.sql
- `payout_digest_opt_out`: 20260915000000_payout_digest_log.sql
- `payout_kyc_status`: 20260818100002_consolidated_financial_ledgers.sql
- `payout_upi`: 20260730000000_init_schema.sql
- `payout_upi_change_requested_at`: 20260812100004_payout_upi_cooling.sql
- `payout_upi_id`: 20260818100002_consolidated_financial_ledgers.sql
- `payout_upi_pending`: 20260812100004_payout_upi_cooling.sql
- `phone`: 20260730000000_init_schema.sql
- `planting_dates`: 20260730000000_init_schema.sql
- `plot_boundary`: 20260818100000_consolidated_core_entities.sql
- `primary_crop`: 20260818100000_consolidated_core_entities.sql
- `trust_score`: 20260730000000_init_schema.sql
- `updated_at`: 20260730000000_init_schema.sql, 20260818100000_consolidated_core_entities.sql
- `user_id`: 20260730000000_init_schema.sql

Policies: [['Service role farmers', 'USING(true)', '', '20260730000000_init_schema.sql'], ['farmers_update_self', 'UPDATE', 'authenticated', '20260817000000_security_advisor_hardening.sql'], ['farmers_update_self', 'UPDATE', 'authenticated', '63.0_security_advisor_remediation.sql'], ['Enable read for all', 'USING(true)', '', '8.1_create_farmers.sql']]

### profiles — canonical columns & source files
- `created_at`: 20260730000000_init_schema.sql
- `full_name`: 20260730000000_init_schema.sql
- `id`: 20260730000000_init_schema.sql
- `phone`: 20260730000000_init_schema.sql
- `role`: 20260730000000_init_schema.sql
- `updated_at`: 20260730000000_init_schema.sql

Policies: [['Service role', 'USING(true)', '', '20260730000000_init_schema.sql'], ['Public profiles are viewable by everyone', 'USING(true)', '', '23.0_rbac_roles.sql']]

### customers — canonical columns & source files
- `address`: 20260730000000_init_schema.sql
- `area`: 20260730000000_init_schema.sql
- `created_at`: 20260730000000_init_schema.sql
- `email`: 20260730000000_init_schema.sql
- `full_name`: 20260730000000_init_schema.sql
- `id`: 20260730000000_init_schema.sql
- `loyalty_points`: 20260730000000_init_schema.sql
- `neighborhood_pod`: 20260730000000_init_schema.sql
- `phone`: 20260818100004_consolidated_rpc_functions.sql
- `phone_number`: 20260730000000_init_schema.sql, 20260818100004_consolidated_rpc_functions.sql
- `status`: 20260730000000_init_schema.sql
- `total_orders`: 20260730000000_init_schema.sql
- `total_spent`: 20260730000000_init_schema.sql
- `updated_at`: 20260730000000_init_schema.sql
- `user_id`: 20260730000000_init_schema.sql

Policies: [['owner_reads_own_customer_row', 'SELECT', 'authenticated', '20260825000000_add_missing_rls.sql'], ['service_role_all_customers', 'ALL', 'service_role USING (true)', '20260825000000_add_missing_rls.sql'], ['customers_admin_read', 'SELECT', 'authenticated', '54.0_enable_rls_critical_tables.sql'], ['customers_admin_insert', 'INSERT', 'authenticated', '54.0_enable_rls_critical_tables.sql'], ['customers_admin_update', 'UPDATE', 'authenticated', '54.0_enable_rls_critical_tables.sql'], ['customers_admin_delete', 'DELETE', 'authenticated', '54.0_enable_rls_critical_tables.sql']]

### consent_log — canonical columns & source files
- `consent_text_version`: 20260825000007_consent_log.sql
- `consent_type`: 20260825000007_consent_log.sql
- `consented_at`: 20260825000007_consent_log.sql
- `date_of_birth`: 20260825000007_consent_log.sql
- `id`: 20260825000007_consent_log.sql
- `ip_address`: 20260825000007_consent_log.sql
- `metadata`: 20260825000007_consent_log.sql
- `user_agent`: 20260825000007_consent_log.sql
- `user_id`: 20260825000007_consent_log.sql
- `withdrawn_at`: 20260825000007_consent_log.sql

Policies: [['owner_reads_consent', 'SELECT', 'authenticated', '20260825000007_consent_log.sql'], ['service_role_all_consent', 'ALL', 'service_role', '20260825000007_consent_log.sql']]

### orders — canonical columns & source files
- `cancelled_at`: 20260810000000_cancel_order_rpc.sql, 20260826000000_cancel_refund_state_contract.sql
- `cluster_id`: 20260730000000_init_schema.sql, 20260818100000_consolidated_core_entities.sql
- `completed_at`: 20260912000000_release_escrow_to_payout.sql
- `coupon_code`: 20260810000000_cancel_order_rpc.sql, 20260826000000_cancel_refund_state_contract.sql
- `coupon_reservation_id`: 20260807000000_coupon_reservations.sql, 20261009000000_webhook_hardening.sql
- `created_at`: 20260730000000_init_schema.sql
- `customer_address`: 20260730000000_init_schema.sql
- `customer_id`: 20260730000000_init_schema.sql
- `customer_name`: 20260730000000_init_schema.sql
- `customer_phone`: 20260730000000_init_schema.sql
- `delivery_notes`: 20260818100000_consolidated_core_entities.sql
- `delivery_type`: 20260730000000_init_schema.sql
- `eco_packaging_fee`: 20260730000000_init_schema.sql
- `farmer_id`: 20260814000005_rebac_and_storage_rls.sql
- `farmer_tip`: 20260730000000_init_schema.sql
- `id`: 20260730000000_init_schema.sql
- `idempotency_key`: 20260730000000_init_schema.sql
- `payment_method`: 20260730000000_init_schema.sql, 20260818100000_consolidated_core_entities.sql
- `payment_status`: 20260730000000_init_schema.sql, 20260818100000_consolidated_core_entities.sql
- `razorpay_order_id`: 20260730000000_init_schema.sql
- `razorpay_payment_id`: 20260730000000_init_schema.sql
- `receipt_token`: 20260730000000_init_schema.sql
- `request_ip`: 20260730000000_init_schema.sql
- `status`: 20260730000000_init_schema.sql
- `tcs_tax_in_paise`: 20260818100000_consolidated_core_entities.sql
- `total_amount`: 20260730000000_init_schema.sql
- `updated_at`: 20260730000000_init_schema.sql, 20260818100000_consolidated_core_entities.sql
- `week_start`: 20260730000000_init_schema.sql

Policies: [['deny_anon_orders', 'ALL', 'anon', '15.0_rls_and_webhook_table.sql'], ['orders_admin_read', 'SELECT', 'authenticated', '54.0_enable_rls_critical_tables.sql'], ['orders_admin_insert', 'INSERT', 'authenticated', '54.0_enable_rls_critical_tables.sql'], ['orders_admin_update', 'UPDATE', 'authenticated', '54.0_enable_rls_critical_tables.sql']]

### payouts — canonical columns & source files
- `amount`: 20260823000000_payouts_and_tax_compliance.sql
- `created_at`: 20260823000000_payouts_and_tax_compliance.sql
- `error_message`: 20260823000000_payouts_and_tax_compliance.sql
- `farmer_id`: 20260823000000_payouts_and_tax_compliance.sql
- `id`: 20260823000000_payouts_and_tax_compliance.sql
- `net_amount`: 20260823000000_payouts_and_tax_compliance.sql
- `order_id`: 20260912000000_release_escrow_to_payout.sql
- `processed_at`: 20260823000000_payouts_and_tax_compliance.sql
- `razorpay_payout_id`: 20260823000000_payouts_and_tax_compliance.sql
- `retry_count`: 20260911000000_async_payout_queue.sql
- `status`: 20260823000000_payouts_and_tax_compliance.sql
- `tcs_amount`: 20260823000000_payouts_and_tax_compliance.sql
- `updated_at`: 20260911000000_async_payout_queue.sql

Policies: [['Service role manages payouts', 'USING(true)', '', '20260823000000_payouts_and_tax_compliance.sql']]

### voice_signatures — canonical columns & source files
- `authorized_speaker_name`: 20260805000008_voice_signatures_crypto_keys.sql
- `created_at`: 20260805000008_voice_signatures_crypto_keys.sql
- `id`: 20260805000008_voice_signatures_crypto_keys.sql
- `key_algorithm`: 20260805000008_voice_signatures_crypto_keys.sql
- `public_key`: 20260805000008_voice_signatures_crypto_keys.sql
- `symmetric_key`: 20260805000008_voice_signatures_crypto_keys.sql
- `symmetric_key_encrypted`: 20260825000006_encrypt_voice_keys.sql
- `symmetric_key_version`: 20260825000006_encrypt_voice_keys.sql
- `updated_at`: 20260805000008_voice_signatures_crypto_keys.sql
- `voice_clone_model`: 20260805000008_voice_signatures_crypto_keys.sql
- `watermark_frequency_hz`: 20260805000008_voice_signatures_crypto_keys.sql

Policies: [['service_role_all_voice_signatures', 'ALL', 'service_role USING (true)', '20260825000000_add_missing_rls.sql']]

### App usage — full location lists (farmers)
```json
{
 "select": [
  "apps/os-gateway/src/app/layout.tsx:48",
  "apps/os-gateway/src/app/farmer/page.tsx:23",
  "apps/os-gateway/src/app/api/ai/farm-update/route.ts:20",
  "apps/os-gateway/src/app/api/farmer/payout-setup/route.ts:30",
  "apps/os-gateway/src/app/api/farmer/payout-setup/route.ts:80",
  "apps/os-gateway/src/app/api/farmer/payout-setup/route.ts:116",
  "apps/os-gateway/src/app/api/farmer/context/route.ts:19",
  "apps/os-gateway/src/app/api/farmer/orders/route.ts:30"
 ],
 "update": [
  "apps/os-gateway/src/app/api/cron/activate-payout-upi/route.ts:29",
  "apps/os-gateway/src/app/api/onboard/route.ts:283",
  "apps/os-gateway/src/app/admin/farmer-verification.tsx:58",
  "apps/os-gateway/src/app/admin/farmer-verification.tsx:85",
  "apps/os-gateway/src/app/admin/farmer-verification.tsx:143",
  "apps/os-gateway/src/app/admin/farmer-verification.tsx:160"
 ],
 "upsert": [
  "apps/os-gateway/src/app/api/auth/otp/verify/route.ts:94",
  "apps/os-gateway/src/app/api/onboard/route.ts:343"
 ]
}
```
