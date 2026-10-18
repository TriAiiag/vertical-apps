-- ==============================================================================
-- JAYEON OS — MIGRATION: W1 r164-D5 (F-A3) — products.created_at NOT NULL
-- Migration: 20261017000001_products_created_at_not_null.sql
-- ==============================================================================
-- Mandate (Chair Z r164, Directive 5 / Finding F-A3):
--   DDL has `created_at TIMESTAMPTZ DEFAULT NOW()` — nullable. Under
--   `ORDER BY created_at DESC` NULLS FIRST, NULL-created products pinned the
--   top of browse page 1 while the keyset guard `(created_at, id) < (cursor)`
--   excluded them beyond it (vanishing inventory), and a NULL `created_at`
--   in the last row made `hasMore:true ∧ nextCursor:null` reachable —
--   contradictory termination signals for infinite scroll.
--
--   Fix: audit → backfill → SET NOT NULL (cheap at pilot catalog size).
--   A NULL `created_at` can only mean a legacy insert that bypassed the
--   DEFAULT; backfilling with the apply-time timestamp is the honest bound
--   (no fabricated history) — the audit block records how many rows were
--   affected so the apply receipt can disclose it.
-- ==============================================================================

-- ─── 1. Apply-time audit: count NULL created_at rows before backfill ────────
DO $$
DECLARE
    v_null_rows INT;
BEGIN
    SELECT count(*) INTO v_null_rows FROM public.products WHERE created_at IS NULL;
    IF v_null_rows > 0 THEN
        RAISE WARNING 'W1-D5 audit: % products row(s) with NULL created_at — backfilling with apply-time now()', v_null_rows;
    ELSE
        RAISE NOTICE 'W1-D5 audit: 0 products rows with NULL created_at — backfill no-op';
    END IF;
END $$;

-- ─── 2. Backfill legacy NULLs with the apply-time timestamp ────────────────
UPDATE public.products
SET created_at = now()
WHERE created_at IS NULL;

-- ─── 3. Enforce NOT NULL going forward (full-scan + lock; trivial at pilot) ─
ALTER TABLE public.products
    ALTER COLUMN created_at SET NOT NULL;

-- ─── 4. Keep the existing DEFAULT explicit (defense against future DDL drift)
ALTER TABLE public.products
    ALTER COLUMN created_at SET DEFAULT now();
