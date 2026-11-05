# External AI route candidates — independent review handoff

**Date:** 2026-11-05  
**Status:** review-only evidence bundle; not approved for merge  
**Target reviewers:** Chair Z / Z.ai review seat and independent adversarial reviewers  
**Related work:** Issue #145 (farmer Auth UUID ↔ farmers.id mapping and schema drift), PR #142 (payout KYC/COD), PR #143 (migration/RLS convergence), Issue #144 (least-privilege rebuild)

## Purpose

The two candidate source files supplied by another AI are preserved verbatim under `docs/security/review-inputs/` so that another reviewer can inspect the exact artifacts. They are deliberately stored as `.ts.txt` documentation inputs and are **not** application route files. This branch does not modify production route paths, Supabase schema, live data, or runtime configuration.

## Preserved candidate inputs

| Candidate | Repository path | SHA-256 of uploaded original |
|---|---|---|
| Farmer context route | `docs/security/review-inputs/2026-11-05-farmer-context.route.candidate.ts.txt` | `72c37c4528025beea14b0cabef6174feb2da4a2a30b54dc3fae0def15f9308bb` |
| Payout setup route | `docs/security/review-inputs/2026-11-05-payout-setup.route.candidate.ts.txt` | `79e5602cc44918e31da498621e03662ad080d21d5e9c9be5aa13be2f26d1834f` |

The files are preserved as received. Do not treat embedded comments in either file as verified facts.

## Independent review findings already observed

These findings are the initial reviewer's observations, not a substitute for the Z.ai review. Reproduce or falsify each one against the current repository and database contract.

### Blocker A — Supabase response destructuring is wrong

Supabase JS query results expose `data` and `error`. Both candidates destructure entity-specific properties such as `farmer`, `recentOrders`, `farmerProducts`, `farmerRow`, `farmerCheck`, and `updated` directly from the query result. Those fields are not the SDK response shape. Expected impact: normal GET/POST paths return false 404/403 or throw while constructing the response.

Required verification: inspect the installed Supabase JS version and its types; write route tests asserting successful and failed responses; use `const { data, error }` and correctly name the local data variable.

### Blocker B — Farmer context selects columns absent from live schema

The context candidate selects `farm_name` and `location` from `public.farmers`. The read-only live `information_schema.columns` inspection for the connected project included `name`, `name_telugu`, `language`, `planting_dates`, `crop_planting_dates`, and `user_id`, but did not include `farm_name` or `location`. The query therefore needs reconciliation before it can work against that live shape.

Do not substitute `farmer_profiles.region` or another field without verifying its foreign key/cardinality and product meaning.

### Positive design point — Auth UID mapping

Both candidates attempt to resolve the farmer using `farmers.user_id = session.userId`, then use the returned farmer entity ID. This is the correct identity-space direction: `session.userId` is the `auth.users.id`; `farmers.id` is a separate entity UUID. Verify the helper and schema at the exact target head and test with deliberately different UUIDs.

### Blocker C — Payout bank details revert to plaintext storage

The payout candidate imports field-crypto helpers but writes `bank_account_number` and `bank_ifsc_code` plaintext columns. Masking a value in the API response does not encrypt the database value. The connected project's live farmers schema did not contain `bank_account_number_encrypted` or `bank_ifsc_encrypted` at the time of inspection.

Do not resolve a schema mismatch by writing bank data in plaintext. Either reconcile and test the encrypted-column migration + key provisioning + migration/backfill path, or disable bank-field writes until a safe storage path is available. Confirm the client response contains no raw bank details or crypto envelope.

### Payout KYC design decision

The candidate adds a pre-configuration KYC gate. PR #142's current direction also enforces KYC at money release, payout claim, settlement and admin approval. The reviewers must decide whether pre-configuration KYC is an additional product rule, not a replacement for use-time money controls. Authenticated farmers must not be able to self-set `payout_kyc_status = 'VERIFIED'` by direct table update.

### Context metric correctness

The candidate labels a rolling 30-day count as `weeklyOrders`; its revenue query counts matching order items without a payment/settlement status or date restriction; `sleepingCustomers` is hard-coded to zero; and it supplies hard-coded farm/location/crop defaults. Require a farmer-domain / finance definition for each metric and handle query errors separately from genuine zero values.

### Notification and input controls

The payout candidate sends a WhatsApp alert before the corresponding database update is confirmed. A later update failure can produce an alert for a change that never happened. Consider a post-commit notification/outbox pattern with retry/idempotency. Also review runtime validation, empty-body semantics, maximum lengths, and whether `farmer_id` should be removed from the client request type because ownership is derived from the authenticated session.

## Requested professional review board

Each relevant seat must produce a claim, exact evidence, confidence, a concrete falsifier, the adversarial counterexample, and a disposition. Pair every seat with a skeptic/shadow; the shadow should attempt to disprove the expert's conclusion rather than merely agree.

1. **Supabase JS / TypeScript contract architect** — response shape, SDK version/types, generated Database types, PostgREST schema cache behavior.  
   **Adversarial shadow:** prove the proposed route works with a real Supabase client result, and try an error response, null data, multiple rows and no rows.
2. **Supabase schema / migration DBA** — current schema vs clean migration chain, live-column contract, migration order, idempotency and production-shaped replay.  
   **Adversarial shadow:** run the candidates against a clone matching current live columns and a clean install; try stale schema cache and missing-column variants.
3. **Auth / multi-tenant BOLA red team** — Auth UID → farmer entity mapping, owner resolution, use of client-supplied IDs, service-role boundaries.  
   **Adversarial shadow:** Farmer A token with Farmer B row ID, absent mapping, duplicate mapping, changed body ID and cross-tenant child records.
4. **Payout / payments / financial controls specialist** — KYC lifecycle, payout instrument change, money release/claim/settle invariants, COD and notification semantics.  
   **Adversarial shadow:** self-verification, suspended KYC racing settlement, failed DB write after alert, duplicate request and payout redirection.
5. **Cryptography / privacy engineer** — bank data encryption at rest, key management, envelope format, masking, plaintext fallback, logs and API serialization.  
   **Adversarial shadow:** inspect persisted values and all response/error/log paths; test missing key, malformed envelope, wrong key and legacy plaintext.
6. **Farmer product / analytics domain expert** — definitions of weekly orders, revenue, active/sleeping customers, crop and locale fields.  
   **Adversarial shadow:** cancelled, unpaid, refunded, split-farmer, duplicated line-item and out-of-window orders; compare displayed metrics to authoritative ledger totals.
7. **QA / release / observability engineer** — behavior-first route tests, error contracts, CI integration, tracing and deploy/rollback ordering.  
   **Adversarial shadow:** intentionally reintroduce each bug and prove that a required test fails; make sure no string-presence test can certify a broken route.

## Method and decision protocol

Use step-back reasoning first: establish the invariant and threat model before debating the code. Use tree-of-options reasoning only where multiple valid designs exist (for example, KYC pre-configuration gate vs money-use gate, or encrypted-column migration vs temporarily disabled writes). Use a dependency graph for schema → route → test → rollout ordering. Use self-consistency only as a cross-check, not as a proof. Use ReAct/PAL/PoT for reproducible tool-backed inspections and executed tests.

Do not publish private chain-of-thought. Publish the auditable rationale only: claims, exact code/schema evidence, tests, counterexamples, confidence, rejected alternatives and decisions. Do not claim independent agents were invoked unless the execution log shows they actually ran.

### Required test cases

- Auth user UUID deliberately differs from farmer row UUID; owner accesses their own context and payout setup, and a second farmer cannot be accessed.
- Missing, null, duplicate or malformed farmer ownership mapping fails safely.
- Query results use the actual SDK response contract; all error and empty states have deliberate HTTP responses.
- Every selected/updated field exists in both a clean migration-built database and a clone of the current live schema.
- Payout GET returns only masked bank information; POST never persists plaintext bank account or IFSC values.
- KYC cannot be self-assigned by authenticated farmer; owner-controlled verification requires evidence; suspension and settlement serialize safely.
- Notification only represents a committed change; failed notification is retried without duplicating the underlying update.
- Dashboard metrics match documented definitions for order status, payment/refund status, date window and farmer-product attribution.
- Negative tests prove Farmer A cannot read/write Farmer B's data through either route or related tables.

## Handoff request to Chair Z / Z.ai

Please inspect both preserved candidate files and the current route implementations on `main`, #142 and #145. Return a concise adjudication table with:
- confirmed findings (and exact file/line/schema evidence);
- findings falsified or stale (with the evidence that falsified them);
- new defects found by the adversarial shadows;
- minimum safe patch design and migration dependencies;
- tests that must fail before the patch and pass after it;
- merge blockers versus follow-up improvements.

Keep candidate files in the documentation-only location until the review is complete. Do not copy them into active application routes, apply migrations, touch database rows, rotate credentials, merge or deploy as part of this review.

## Execution boundary

This branch is an evidence handoff only. It contains no application implementation fix, no live database DDL, no live data changes, and no production deployment.
