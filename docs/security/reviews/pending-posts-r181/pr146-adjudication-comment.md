## r180 Chair Z adjudication — AI route candidates (PR #146)

**Verdict: both candidates correctly quarantined. Neither is safe to adopt as an application fix.** Two ideas are salvageable (`farmers.user_id` ownership mapping; removal of the `payout_kyc_status:"VERIFIED"` self-stamp); everything else regresses or leaves the real blockers unresolved. Full evidence-backed report (131 lines) delivered with the r180 receipt in #103.

### What was executed (not asserted — executed)

| Evidence | Method | Result |
|---|---|---|
| File integrity | raw + contents API, double endpoint | farmer-context SHA-256 `72c37c45…8bb` **matches**; payout-setup `1f0dd47b…5b7` **does NOT match** the recorded `79e5602c…34f` (see CUSTODY-1) |
| SDK contract | real `@supabase/supabase-js@2.107.0` (main's pin) against live project, 10 read-only cases | result keys exactly `["success","error","data","count","status","statusText"]`; reproduced `42703` (farm_name), `42703` (bank_account_number_encrypted), `PGRST116` (0-row/multi-row `.single()`) |
| Live schema | `chair_probe_v1` catalog probes (service-role, SELECT-only) | farmers = 36 cols; `farm_name`/`location`/`name_te`/`preferred_language`/`kyc_status`/`*_encrypted` all absent; `user_id` partial UNIQUE index; `payout_kyc_status` TEXT default `'UNVERIFIED'`, no CHECK |
| Migration ledger | live `supabase_migrations.schema_migrations` vs main | 80 applied vs 87 on main; **28 unapplied**, incl. `20260825000005_encrypt_bank_fields.sql` |
| Shadows | 2 independent adversarial agents executed (IDs in receipt); all load-bearing claims re-verified by chair; 2 shadow claims falsified | new defects below |

### Adjudication of handoff findings

| Finding | Verdict | Key evidence |
|---|---|---|
| Blocker A — destructuring | **CONFIRMED** | `{ farmer, error }` etc. → all undefined → 404 for everyone (fail-closed). `tsc --noEmit` is blind: admin client returns `any` (`lib/supabase.ts:97,112`). Only behavior tests catch it |
| Blocker B — `farm_name`/`location` absent | **CONFIRMED** | live `42703 column farmers.farm_name does not exist`; the candidate's own comment claiming a live-safe select list is false |
| Positive — user_id mapping | **CONFIRMED correct** | matches `/api/products` + `/api/farmer/orders` control pattern; partial unique index makes `.single()` shape-safe |
| Blocker C — plaintext bank writes | **CONFIRMED** | L133/L136 drop the envelope write main has; also fails `.agents/evals/behavioral/tests/test_phase6_compliance.py::test_L7W_payout_setup_encrypts_on_write` |
| KYC pre-config gate | **CONFIRMED open decision** | `'VERIFIED'` casing matches PR #142's admin RPC domain; deleting the self-stamp is correct (it is currently the only writer repo-wide); until #142 lands the gate 403s for all farmers — acceptable only because the route is already broken today |
| Metric correctness | **CONFIRMED and amplified** | 30-day count labeled `weeklyOrders` and rendered as **today's** in the Telugu greeting (`useFarmCompanion.ts:67`); revenue has no date/payment/refund filters; `sleepingCustomers: 0` hard-coded |
| Notification/input | **CONFIRMED** | alerts precede the update; `farmer_id` dead; `{}` → "success"; bad JSON → 500 |

### New defects (selection — full list in the r180 report)

- **CUSTODY-1** — the preserved payout-setup bytes do not match the handoff's recorded SHA-256 (two endpoints + git blob `9230053a`, size 7669; no line-ending variant matches). Re-pin the hash or annotate the revision history.
- **PAY-N2 (major, pre-existing)** — `cron/activate-payout-upi` activates a staged UPI after 24h with **no KYC/status re-check** and an unconditional update. A farmer staged while VERIFIED, then SUSPENDED, still gets the new UPI activated. PR #142 modifies `cron/payout`, not `activate-payout-upi` — recommend extending #142 (review comment posted there).
- **PAY-N3 (major-ish, pre-existing)** — lost-update race between POST and the cron's SELECT→UPDATE window; farmer told "activated after 24 hours" while the new pending value is erased.
- **CTX-N1 (major, pre-existing)** — the **only** frontend consumer (`useFarmCompanion.ts:32`) calls `/api/farmer/context` with no Authorization header → `withFarmerAuth` 401s. The feature is dead end-to-end even with a perfect route.
- **PAY-N5 (minor)** — `maskField` returns `'****'+last4`: stored values ≤4 chars are echoed **in full** inside the "mask".
- **PAY-N7 (info)** — `jayeon_evals.py:1322` KYC probe passes **vacuously** on the candidate (substring `kyc_status` ⊂ `payout_kyc_status`; `"verified"` ⊂ the 403 error string). Exactly the string-presence trap the QA seat warns about.
- **DRIFT-1 (new schema fact)** — live `order_items.product_id` FK is `ON DELETE RESTRICT`; repo `init_schema.sql:219` says `SET NULL` and no migration bridges them → the init file was edited in place after being applied live. Belongs in #143's chain-repair scope.
- Falsified during adjudication: *"TS strict catches `mask(null)`"* (false — `any` client) and *"order_items SET NULL erases sales history"* (false on live — RESTRICT).

### Disposition

- Keep PR #146 **draft**; do not merge as an application fix (agreed). Runtime-harmless as docs, but resolve CUSTODY-1 first.
- Minimal safe patch + behavior tests for the **live routes on main** will be proposed separately (branch `fix/r181-*`), salvaging exactly the two sound ideas above. Schema → route → test → rollout ordering and the must-fail-before/pass-after test matrix are specified in the r180 report (§5–§6).

*No application routes, migrations, data, credentials, or deployments were touched by this review. All DB access read-only. Two independent shadow agents executed; their outputs adjudicated claim-by-claim in the report.*
