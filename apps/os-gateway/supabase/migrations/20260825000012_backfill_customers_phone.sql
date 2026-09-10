-- ====================================================================
-- 🔐 SECURITY FIX (NEW-S1, red-team audit 2026-09-03): customers phone
-- column drift — backfill + bidirectional sync.
--
-- File: 20260825000012_backfill_customers_phone.sql
--
-- RED-TEAM FINDING (registered NEW-S1; missed by every prior round
-- including the Phase-7 zip): the customers table has TWO phone columns.
--
--   phone_number TEXT NOT NULL UNIQUE   (init schema 20260730000000 —
--                                        the REAL column, populated by
--                                        checkout/OTP flows, indexed)
--   phone        TEXT                    (added by 20260818100004, NEVER
--                                        populated — no writer, no backfill)
--
-- Every reader of customers.phone has been a silent no-op since 2026-08-18:
--   • api/admin/customers/bulk/route.ts   — duplicate check never matched
--   • api/admin/customers/route.ts        — duplicate check never matched
--   • api/orders/status/route.ts          — customer lookup ALWAYS empty
--     → the customer order-status feature has been silently broken
--
-- The corrected routes (this bundle) all query phone_number — the
-- canonical column. This migration additionally backfills the vestigial
-- `phone` column from `phone_number` and keeps the two in sync via
-- trigger, so any yet-undiscovered legacy reader keeps working and the
-- UNIQUE constraint semantics stay on phone_number (the sync trigger
-- deliberately does NOT enforce uniqueness on phone; phone_number
-- remains the single source of truth).
--
-- LONG-TERM RECOMMENDATION (not done here, needs a coordinated sweep):
-- migrate remaining readers to phone_number, then drop the vestigial
-- phone column entirely. The trigger makes the interim safe.
-- ====================================================================

-- 1. One-time backfill: vestigial column ← real column.
UPDATE public.customers
SET phone = phone_number
WHERE
  (phone IS NULL OR phone = '')
  AND phone_number IS NOT NULL AND phone_number <> '';

-- 2. Keep them in sync going forward (both directions, idempotent).
CREATE OR REPLACE FUNCTION public.sync_customers_phone_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Canonical: phone_number. If only phone was supplied, mirror it.
    IF (NEW.phone_number IS NULL OR NEW.phone_number = '') AND NEW.phone IS NOT NULL THEN
        NEW.phone_number := NEW.phone;
    END IF;
    -- Mirror the canonical value into the vestigial column.
    IF NEW.phone_number IS NOT NULL AND NEW.phone_number <> ''
       AND (NEW.phone IS NULL OR NEW.phone = '' OR NEW.phone IS DISTINCT FROM NEW.phone_number) THEN
        NEW.phone := NEW.phone_number;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customers_phone_sync ON public.customers;
CREATE TRIGGER trg_customers_phone_sync
BEFORE INSERT OR UPDATE OF phone, phone_number ON public.customers
FOR EACH ROW
EXECUTE FUNCTION public.sync_customers_phone_columns();

-- 3. `full_name` ↔ legacy `name` drift guard: the admin routes were
--    written against a `name` column that has never existed. Rather than
--    adding a duplicate PII name column, the corrected routes use
--    full_name (with PostgREST select aliases preserving response keys).
--    No schema change here — this comment exists so the next auditor
--    knows it was a deliberate decision, not an oversight.

-- APPLY VERIFICATION (run after migration):
--   SELECT COUNT(*) FROM public.customers
--   WHERE phone IS NULL AND phone_number IS NOT NULL;
--   -- → 0  (backfill complete)
--
--   INSERT INTO public.customers (full_name, phone_number)
--   VALUES ('Sync Probe', '9999990000') RETURNING phone;
--   -- → phone = '9999990000' (trigger mirrors)
--   DELETE FROM public.customers WHERE phone_number = '9999990000';
