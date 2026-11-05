## r181 review — F-01 covers the money paths, but the UPI activation cron is still an ungated money-routing change (PAY-N2/N3)

**Context:** r180 adjudication of the PR #146 AI route candidates surfaced two pre-existing defects in `apps/os-gateway/src/app/api/cron/activate-payout-upi/route.ts` that sit squarely in this PR's money-truth scope but are not addressed by its current diff (it modifies `cron/payout`, not `activate-payout-upi`).

### PAY-N2 (major) — activation has no KYC/status re-check

The cron selects farmers with a non-null `payout_upi_pending` and `payout_upi_change_requested_at` older than 24h, then activates unconditionally:

```ts
// activate-payout-upi/route.ts (current main)
const { data: readyUpdates } = await supabase
    .from('farmers')
    .select('id, payout_upi_pending')
    .not('payout_upi_pending', 'is', null)
    .lt('payout_upi_change_requested_at', twentyFourHoursAgo);
// ...
await supabase.from('farmers').update({
    payout_upi_id: farmer.payout_upi_pending,
    payout_upi_pending: null,
    payout_upi_change_requested_at: null
}).eq('id', farmer.id);
```

Failure sequence: farmer stages a UPI change while `payout_kyc_status='VERIFIED'` → admin sets `SUSPENDED` via this PR's `verify_farmer_payout_kyc` → 24h later the cron **still activates the new UPI**. The use-time gate this PR builds for release/claim/settle is bypassed at the moment the payout *destination* actually changes. A suspended farmer's money can be redirected to an attacker-controlled VPA staged before suspension.

**Recommended fix in this PR's scope:** the activation query gains `.eq('payout_kyc_status', 'VERIFIED')` (or `not in ('SUSPENDED','REJECTED')` per product intent), and the update becomes conditional — `.eq('payout_upi_pending', farmer.payout_upi_pending)` — or a single transactional RPC.

### PAY-N3 (major-ish) — lost-update race between POST and the cron window

A farmer POST landing between the cron's SELECT and UPDATE has its fresh `payout_upi_pending` silently nulled while the **old** UPI activates — after the API told the farmer "It will be activated after 24 hours." The conditional update above closes this too; alternatively an RPC like the PR's other single-round-trip patterns.

### Test that must fail before / pass after

Stage `payout_upi_pending` on two farmers — one `VERIFIED`, one `SUSPENDED` — advance the clock past 24h, invoke the cron handler (mocked clock + mocked supabase), assert only the VERIFIED farmer's `payout_upi_id` changes and the suspended farmer's pending value survives.

---

Related but deliberately **not** in this comment's ask: `r181` (branch `fix/r181-farmer-route-mapping-and-payout-gates`) closes the self-stamp on the farmer route side so that `payout_kyc_status='VERIFIED'` can only come from this PR's admin workflow — the two changes are complementary halves of the same invariant.
