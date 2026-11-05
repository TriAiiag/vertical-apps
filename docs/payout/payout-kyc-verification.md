# Payout KYC Verification — Owner-Controlled Workflow (WO-E F-01, r242)

> Status: implemented by `supabase/migrations/20261104000003_wo_e_kyc_verification_workflow.sql`.
> Companion to the use-time gate (`20261104000000`) and the queue boundary
> (`20261104000002`). This file is the operating procedure for the only door
> that can set `farmers.payout_kyc_status = 'VERIFIED'`.

## Why this exists

The old payout-setup route queried a `farmers.kyc_status` column that no
migration ever created, then **self-stamped** `payout_kyc_status='VERIFIED'`
on the same request — the gate certified itself, so no KYC verification ever
actually existed. WO-E removed the self-stamp and moved the gate to where
money MOVES (release decision, claim, settle, admin approve). That made the
honest default `UNVERIFIED` — and made a controlled verification procedure
mandatory, or every farmer stays held forever.

## The single door

`verify_farmer_payout_kyc(farmer_id, decision, actor, evidence, notes)` —
`SECURITY DEFINER`, **service_role key only** (revoked from PUBLIC/anon/
authenticated via catalog enumeration). It:

1. validates the decision vocabulary (`VERIFIED` | `REJECTED` | `SUSPENDED`);
2. requires a non-empty **actor** string (who decided);
3. writes an append-only row to `payout_kyc_verifications`
   (farmer, decision, actor, evidence JSONB, notes, decided_at);
4. flips `farmers.payout_kyc_status` — in the SAME transaction, so a status
   change without an audit trail cannot exist.

Farmers can **read** their own verification decisions (RLS: farmer-owner
SELECT policy); nobody but service_role can write them.

## Operating procedure (owner-run, zero-farmer phase)

1. **Trigger.** A payout lands in `HELD_FOR_REVIEW` (the admin payouts
   review queue shows `.eq("status", "HELD_FOR_REVIEW")` rows), or a farmer
   requests payout enrollment.
2. **Collect evidence** against the farmer's registered payout instrument:
   - UPI VPA: name-match via a UPI penny-drop/verification check (provider
     report screenshot or API response reference id is acceptable evidence
     at the zero-farmer stage);
   - bank account: penny-drop name-match + IFSC validation;
   - identity cross-check: the farmer's registered phone (OTP-verified at
     login) matches the payout instrument's holder name, or a government ID
     on file for the holder.
3. **Decide.** Run the RPC with the service_role key, e.g. via the Supabase
   SQL editor or a one-off admin script:

   ```sql
   SELECT public.verify_farmer_payout_kyc(
     p_farmer_id := '<uuid>',
     p_decision  := 'VERIFIED',
     p_actor     := 'owner:<name>',
     p_evidence  := '{"instrument":"upi","vpa":"...@upi",
                     "name_match":"exact","provider_ref":"..."}'::jsonb,
     p_notes     := 'penny-drop 2026-11-05, name exact match'
   );
   ```

4. **Record-keeping.** `payout_kyc_verifications` is the audit trail (DPDP
   2023 §6-8 discipline: purpose-linked, attributable, timestamped). Do not
   delete rows; a later change is a new row, never an edit.

## Revocation

The same RPC with `p_decision := 'SUSPENDED'` (or `'REJECTED'`). Effects,
by design:

- new releases for that farmer go to `HELD_FOR_REVIEW`;
- the claim boundary skips the farmer's `PENDING` queue rows (frozen);
- a payout claimed before revocation is refused at the settle boundary
  (structured `kyc_hold`, moved to `HELD_FOR_REVIEW`, no retry burn);
- already-`PROCESSED` payouts are NOT retroactively un-settled (money moved;
  recovery is the dispute/refund path, not a KYC flip).

## What this workflow deliberately is NOT

- Not self-service: farmers cannot verify themselves, by route or by RLS.
- Not silent: every decision is attributable (actor) and evidenced.
- Not a one-way ratchet: `SUSPENDED` exists precisely so a verification can
  be withdrawn when evidence goes stale.
