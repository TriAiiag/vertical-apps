-- ==============================================================================
-- JAYEON OS — STEP 2 PHASE 2: RETITLE UNIT-SENTINEL VARIANT TITLES (PC-7 / R204-D4)
-- Migration: 20261024000001_retitle_variant_sentinels.sql
-- Directives: Issue #103 — r207 PC-7, r208 §1.7, r209 Part E-6 (E-6 amendment)
--
-- PURPOSE:
--   The Phase-1 backfill (20261023000000_step2_variant_primitives.sql:172)
--   copied products.unit into product_variants.title via
--   COALESCE(NULLIF(TRIM(p.unit), ''), '1 unit'), leaving unit-echo sentinels
--   ('kg', 'dozen', '1 unit', 'bunch', '100g', ...) as user-facing titles on
--   the default variants. A sentinel title is not a qualitative variant name.
--   Phase-2 render-side synthesis (apps/shared-logic/src/variant-title.ts,
--   formatVariantTitle) derives the localized measure phrase from
--   (quantity, unit) whenever title is empty or a sentinel, so the correct
--   stored value for these rows is '' — NOT NULL (title is TEXT NOT NULL,
--   20261023000000:27) and NOT a system-fabricated calque like 'Standard'.
--
-- SCOPE:
--   Restricted to is_default = true — exactly the rows the Phase-1 backfill
--   created. Farmer-authored (non-default) titles are user data; retitling
--   them is a product decision, not a data repair, and stays out of scope.
--
-- PIPELINE (r209 E-6 amendment — order-matched to the TS pre-treatment in
--   variant-title.ts isUnitSentinel):
--     strip outer parentheses -> strip trailing dots -> strip leading
--     [\d\s.]+ -> TRIM -> LOWER
--   Catches '(kg)', 'kg.', 'kg<TAB>', '100g', '2litre', '1 unit', 'KG',
--   'Dozen'. PG class-shorthands \d and \s are valid in REGEXP_REPLACE
--   (in-tree precedent: 20261021200000:235).
--
-- TOKEN LIST: single-sourced with SENTINEL_UNIT_TOKENS in
--   apps/shared-logic/src/variant-title.ts (42 tokens). The O-4 jest battery
--   (variant-title.test.ts) asserts set-equality, case-normalized, so this
--   IN-list and the runtime whitelist can never drift silently.
--
-- FORWARD-ONLY: no applied migration is edited; this file is additive.
-- ==============================================================================

UPDATE public.product_variants
SET title = '',
    updated_at = NOW()
WHERE is_default = true
  AND LOWER(TRIM(
        REGEXP_REPLACE(
          REGEXP_REPLACE(
            REGEXP_REPLACE(title, '^\(+|\)+$', '', 'g'),
            '\.+$', '', 'g'),
          '^[\d\s.]+', '', 'g')
      )) IN (
      'kg', 'kgs', 'kilogram', 'kilograms', 'g', 'gm', 'gms', 'gram', 'grams',
      'unit', '1 unit', 'piece', 'item', 'bunch', 'bundle', 'box',
      'l', 'liter', 'litre', 'litres', 'liters', 'ltr', 'ml', 'milliliter', 'milliliters',
      'bead', 'poosa', 'dozen',
      'పూస', 'కిలో', 'కిలోలు', 'గ్రాము', 'గ్రాములు',
      'లీటరు', 'లీటర్లు', 'కట్ట', 'కట్టలు', 'కాయ', 'కాయలు',
      'డబ్బా', 'డబ్బాలు', 'పూసలు'
    );
