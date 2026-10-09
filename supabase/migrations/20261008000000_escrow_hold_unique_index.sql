-- Migration to ensure escrow_ledger has a unique index for ESCROW_HOLD rows per order
-- This enforces the "perfectly safe from double-writes" invariant at the database level.
-- See Issue #87 and PR #88 RC-2.

CREATE UNIQUE INDEX IF NOT EXISTS uq_escrow_hold_per_order
ON public.escrow_ledger (order_id)
WHERE type = 'ESCROW_HOLD';
