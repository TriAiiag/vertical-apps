-- Migration: 20261026010000_escrow_refund_unique_index.sql
-- Ensure partial unique index uniq_order_refund exists on public.escrow_ledger(order_id, type) WHERE type = 'ESCROW_REFUND'
-- Idempotent forward-only creation to resolve unapplied state in live DB (F-3.2)

CREATE UNIQUE INDEX IF NOT EXISTS uniq_order_refund
ON public.escrow_ledger(order_id, type)
WHERE type = 'ESCROW_REFUND';
