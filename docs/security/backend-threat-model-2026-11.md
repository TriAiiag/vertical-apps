# Backend Threat Model — 2026-11 (WO-BF-001 Phase-0)

Status: **verified against live probes (2026-11-05) + source at exact heads.** Assets, trust boundaries, attacker paths, controls present/absent. Companion: `backend-foundation-findings-2026-11-05.md` (F-register).

## 1. Assets (what an attacker wants)

| Asset | Where | Sensitivity |
|---|---|---|
| Farmer PII + financial data | `farmers` (plaintext `bank_account_number`, `bank_ifsc_code`, `pan_number`, `phone`, GPS lat/lng, `payout_upi_id`) | Critical (DPDP 2023 §6–8 discipline; RBI UPI ecosystem) |
| Customer PII | `saved_addresses` (full_address, customer_phone), `wishlist_items`/`wishlists` (customer_phone), `profiles` (phone, role), `customers` | Critical |
| Money flows | `payouts`, `escrow_ledger`, `wallet_ledgers`, `loyalty_ledger`, `trust_ledger`, `tcs_remittance_log`; Razorpay keys/webhooks | Critical |
| KYC integrity | `farmers.payout_kyc_status` + `payout_kyc_verifications` (new in #142) | Critical (gate-truth) |
| Role/admin surface | `profiles.role` → 35 admin route files; `jayeone_admin_session` cookie | Critical |
| Platform integrity | migrations chain, storage buckets (farm_videos, review_images, jayeone-vault, purity_records), eval/CI system | High |

## 2. Trust boundaries (verified)

| TB | Boundary | Principal | Guards at boundary | Verified strength |
|---|---|---|---|---|
| TB1 | Browser ↔ Supabase anon key | anon | RLS policies + grants | **WEAK for 24 tables (F-02)**; strong for money RPCs (EXECUTE revoked) |
| TB2 | Authenticated farmer JWT (Twilio OTP) | authenticated | RLS; `withFarmerAuth` (Bearer→`auth.getUser`) | **WEAK: farmers/profiles column-unrestricted UPDATE (F-01/F-03)** |
| TB3 | Admin session cookie | `jayeone_admin_session` | `verifyAdminSession`: HMAC-SHA256 signed, 8h, timing-safe compare, fail-closed (source-verified) | Solid; residuals: class-bearer (no identity binding/revocation), edge lane checks presence-only (SHADOW-N4) |
| TB4 | Cron secret | Bearer CRON_SECRET | `requireCronSecret`: timing-safe, 503 fail-closed (source-verified) | Solid |
| TB5 | Service-role key | service_role | none (bypasses RLS by design); app-layer `.eq()` only; `any`-typed client (no compile-time shape checks) | Structural risk (SEC-N13); placeholder-key fail-open (SHADOW-N6) |
| TB6 | Razorpay/Twilio webhooks | signature + dedupe | `webhook_events` dedupe (live); signature verify | Out of this round's file scope (prior rounds verified) |
| TB7 | GitHub/CI/Vercel supply chain | PAT, Actions secrets | 12–14 workflows run green; **branch protection cannot exist (private repo, free plan — plan-level 403, settled)** | Compensating control required (WO-9) |

## 3. Attacker paths (each = F-register entry)

> **【r1 correction 2026-11-06】** The prior header "all latent-live: auth.users=0" was wrong for anonymous paths — they need no principal. Corrected: **paths 2, 4-read and 8 are ACTIVE configuration today** (21-table anonymous-read class, re-derived census committed); **paths 1, 3, 4-write, 5 are LATENT** (need the first authenticated principal); **path 7 is structural**. Layer caveat: DB-policy layer CONFIRMED; HTTP-layer PoC UNVERIFIED (archived anon key 401).

1. **Self-verify KYC → money exit (F-01) — LATENT:** authenticated PATCH `farmers.payout_kyc_status='VERIFIED'` (grants p5/p5b/p36 + policy p14 + no triggers p15) → passes release hold, claim JOIN, settle gate 3b, admin approve → PROCESSED → manual disbursement. Defender counter: REVOKE column + trigger coupling to the audited verify RPC. Chess: attacker's only counter is service-key compromise (TB5) — strictly harder.
2. **Anonymous PII harvest (F-02) — ACTIVE TODAY:** `GET /rest/v1/farmers?select=bank_account_number,pan_number,phone,lat,lng` (policy `Enable read for all` USING true); same class on 20 further tables incl. saved_addresses/wishlists/wishlist_items/profiles/farmer_profiles/disease_detections/field_observations/notary_key_registry/scan_notary_log/sovereign_plots (r1 census); customers full-CRUD to any authenticated (latent). Live census: 36 phone / 36 name / 35 GPS populated; bank/IFSC/PAN/UPI empty today (synthetic population — becomes real PII at first real farmer). Counter: r239 policy sweep + column restriction.
3. **Self-elevation (F-03) — LATENT:** `UPDATE profiles SET role='admin'` on own row (column granted p36; ALL owner policy p35; triggers protect phone only) → 35 admin files. Counter: REVOKE + RPC-only role changes.
4. **Cross-tenant storage write (F-12) — write LATENT / public-read ACTIVE-config:** authenticated INSERT any path into farm_videos/review_images (WITH CHECK bucket-only); public vault buckets (jayeone-vault, purity_records) with zero policies, public=true, contents unprobed. Counter: owner-prefix WITH CHECK; private buckets; bucket-content probe.
5. **Refund-queue abuse (F-10) — LATENT:** `POST /rest/v1/rpc/claim_pending_refund` (EXECUTE to authenticated) — reads claimed escrow row (amounts, Razorpay ids) + claim-and-abandon latency DoS (self-healing 300s). Counter: REVOKE + return-type restriction.
6. **Silent money-config corruption (F-07):** suspended farmer's staged UPI activated by cron without KYC recheck; farmer's newer request lost (no CAS). Counter: KYC conjunct + CAS + accounting.
7. **Direct checkout RPC money fabrication (F-14 — r1 NEW, P0) — LATENT (needs one authenticated principal):** `POST /rest/v1/rpc/process_checkout` with fabricated `p_total_amount`, `price_locked`, `p_payment_status='PAID'` — SECURITY DEFINER + EXECUTE to authenticated stores caller values verbatim (clone-reproduced: 1-paise PAID order, zero-priced items, real stock decrement, `total_spent` corruption). Downstream: release/payout amounts aggregate the fabricated `price_locked`; webhook amount-reconciliation skipped for already-PAID orders. Counter: DB-owned canonical pricing + non-terminal-only `p_payment_status` + red-first direct-RPC regression test (WO-0b).
8. **KYC revocation race (PAY-N19 — r1 reopened) — race CONFIRMED on clone:** settlement/release read `farmers.payout_kyc_status` without `FOR SHARE`; a revocation committing inside the decision window does not block the settle (reproduced: payout PROCESSED with farmer SUSPENDED). Counter: `FOR SHARE` on both KYC reads (fix verified in clone → structured kyc_hold) + recurring quarantine sweeper.
9. **Trust-compromise path (TB5) — structural:** service key or admin cookie theft → full farmers table (RLS bypass), ledger rewrite. Mitigations: key rotation (deferred by owner — re-flagged F-11), audit trails, least-privilege RPCs (present in #142).

## 4. Controls present (verified — keep and extend)

- RLS enabled on 97/97 public tables (re-confirmed); deny patterns exist (`deny_anon_orders`, `address_book`, customers deny-anon-INSERT).
- Money RPCs: 9 SECURITY DEFINER, pinned search_path, EXECUTE service-role-only (except F-10); #142's claim/settle chain is genuinely well-designed (SKIP LOCKED + lease + replay gates + conservation asserts + KYC recheck under payout-row lock).
- Escrow ledger: release-once unique partial index, refund unique index, refund-queue index (live, p28).
- Webhook dedupe: `webhook_events` (live operative) + `processed_webhooks` UNIQUE (orphaned but constrained).
- Admin/cron guards: signed timing-safe (source-verified this round).
- CI: 12–14 lanes green on PR heads incl. real-PG behavioral suite + Playwright E2E; drift-monitor fail-loud fix staged in #142.
- Custody discipline: prompt-archive SHA256SUMS recompute 4/4 exact (r181-wf).

## 5. Controls absent (the gap list)

- Column-level privilege hygiene on gate-truth columns (F-01, F-03).
- Permissive-policy sweep (F-02/F-08) — 27 policies.
- Storage owner-prefix constraints + vault privacy (F-12).
- Branch protection (impossible on plan — compensating control decision needed).
- Live-schema contract gate for routes (F-04/QA-N11); frontend auth plumbing (F-05); transactional outbox for alerts (API-N3); HTTP-layer PoC evidence for F-01/02/03.

## 6. Residual risks accepted (owner decisions pending)

- Key rotation deferral (F-11) — acceptable pre-launch, mandatory before first real user.
- Manual last-mile disbursement bounds PAY-N19/F-01 practical impact — not a substitute for the fix.
- 0-real-users severity frame: authenticated-principal paths latent; **anonymous-read class ACTIVE today (21 tables, r1 census)**; DB-layer evidence deterministic (policy+grant+trigger census), HTTP-layer PoC remains UNVERIFIED (stale wrapped anon key in archive). KYC revocation race (PAY-N19) reopened and clone-confirmed; checkout money-boundary gap (F-14) added as P0 — the DB, not the app route, must own canonical prices and payment-state transitions.
