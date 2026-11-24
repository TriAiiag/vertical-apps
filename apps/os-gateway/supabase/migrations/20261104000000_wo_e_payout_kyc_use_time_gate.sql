-- ==============================================================================
-- JAYEON OS — WO-E F-01: payout-KYC use-time gate (issue #103, r234)
-- ==============================================================================
-- Defect (byte-verified at main @ 902d900, r231):
--   The payout-setup POST gated config on farmers.kyc_status — a column NO
--   migration ever creates (PGRST204 on a migrations-built DB -> every save
--   403s) — with a lowercase 'verified' vocabulary mismatch on top. Worse,
--   the same request then self-stamped payout_kyc_status='VERIFIED': the
--   gate certified itself, so no KYC verification ever actually existed.
--
-- Design (r233 settled, Option A — gate moves from config-time to use-time):
--   * Config-time gate REMOVED. Stored payout details are inert: last-mile
--     disbursement is manual (A-⑼), and the UPI cooling + field crypto
--     stay in force at config time.
--   * The self-stamp is gone: payout_kyc_status stays honestly UNVERIFIED
--     until a KYC-verification actor sets it (out-of-band, owner-gated).
--   * KYC is enforced where money MOVES — the release decision. This
--     migration replaces release_escrow_for_order with a per-farmer
--     payout_kyc_status recheck: an unverified farmer's payout enters the
--     ledger as HELD_FOR_REVIEW (not PENDING), so the admin review gate —
--     which now also refuses approve for unverified farmers (route change,
--     same PR) — is the single door through which unverified money can
--     pass, and it opens only for a human decision.
--   * The scan (find_releaseable_orders) is deliberately UNCHANGED: KYC
--     does not block release into the held bucket — the farmer's money
--     still gets accounted; only its exit to payable is KYC-gated.
--
-- Mirrored byte-identical in apps/os-gateway/supabase/migrations/.
-- Forward-only, idempotent (CREATE OR REPLACE — house pattern).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.release_escrow_for_order(
  p_order_id UUID,
  p_threshold BIGINT DEFAULT 10000000
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order public.orders;
    v_farmer RECORD;
    v_results JSONB := '[]'::jsonb;
    v_has_rows BOOLEAN := FALSE;
    v_established BOOLEAN;
    v_payout_status TEXT;
    v_kyc_status TEXT;
BEGIN
    SELECT * INTO v_order FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF v_order.id IS NULL THEN
        RAISE EXCEPTION 'release_escrow_for_order: order % not found', p_order_id;
    END IF;

    -- D-1 guards, rechecked under lock ------------------------------------
    IF v_order.status <> 'COMPLETED' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'order_not_completed');
    END IF;

    IF v_order.completed_at IS NULL
       OR v_order.completed_at > NOW() - INTERVAL '48 hours' THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'dispute_window_open');
    END IF;

    -- WO-D P0-3 (r228): the admission set mirrors the scan exactly. A
    -- REFUND_INITIATED / REFUNDED / PARTIALLY_REFUNDED order refuses here
    -- (reason carries the vocabulary) — refund-vs-release serialization is
    -- the orders row's payment_status under FOR UPDATE, same discipline as
    -- the refund side's atomic claim.
    IF v_order.payment_status NOT IN ('PAID', 'COD_PAID') THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'payment_status_not_releasable',
                                  'payment_status', v_order.payment_status);
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.disputes d
        WHERE d.order_id = p_order_id
          AND d.status IN ('pending', 'under_investigation', 'escalated')
    ) THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'active_dispute');
    END IF;

    -- Audit-chain repair (idempotent, runs on EVERY path incl. replay):
    -- flip the capture-time hold row when present. Covers webhook-written
    -- RAZORPAY holds AND the COD holds mark-cod-collected writes (r228).
    UPDATE public.escrow_ledger
       SET status = 'RELEASED',
           processed_at = NOW(),
           updated_at = NOW()
     WHERE order_id = p_order_id
       AND type = 'ESCROW_HOLD'
       AND status = 'PENDING';

    -- Idempotency backstop: replay is a no-op with the prior outcome ------
    IF EXISTS (
        SELECT 1 FROM public.escrow_ledger e
        WHERE e.order_id = p_order_id AND e.type = 'ESCROW_RELEASE'
    ) THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', true,
                                  'replayed', true);
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.payouts p
        WHERE p.order_id = p_order_id
    ) THEN
        RAISE EXCEPTION 'release_escrow_for_order: order % has payouts rows but no ESCROW_RELEASE audit row', p_order_id;
    END IF;

    -- Per-farmer aggregation from the system of record ---------------------
    FOR v_farmer IN
        SELECT p.farmer_id,
               ROUND(SUM(oi.quantity * oi.price_locked))::BIGINT AS amount
        FROM public.order_items oi
        JOIN public.products p ON p.id = oi.product_id
        WHERE oi.order_id = p_order_id
          AND p.farmer_id IS NOT NULL
        GROUP BY p.farmer_id
    LOOP
        v_has_rows := TRUE;

        -- D-2 gate: established = >= 3 distinct completed orders whose money
        -- the platform held, on EITHER rail (WO-D r228: COD_PAID counts —
        -- a farmer's delivery track record is rail-blind).
        SELECT COUNT(DISTINCT o.id) >= 3
          INTO v_established
          FROM public.orders o
          JOIN public.order_items oi2 ON oi2.order_id = o.id
          JOIN public.products p2 ON p2.id = oi2.product_id
         WHERE p2.farmer_id = v_farmer.farmer_id
           AND o.status = 'COMPLETED'
           AND o.payment_status IN ('PAID', 'COD_PAID');

        -- WO-E F-01 (r234): the use-time KYC recheck. payout_kyc_status is
        -- the canonical column (farmers.kyc_status never existed); the
        -- vocabulary is the schema's uppercase one. IS DISTINCT FROM keeps
        -- NULL (pre-47.0-era rows) safely on the unverified side.
        SELECT f.payout_kyc_status
          INTO v_kyc_status
          FROM public.farmers f
         WHERE f.id = v_farmer.farmer_id;

        -- Conservative at every boundary: >= threshold reviews, unproven
        -- farmers review, unverified payout KYC reviews (WO-E F-01).
        IF v_farmer.amount >= p_threshold
           OR NOT v_established
           OR v_kyc_status IS DISTINCT FROM 'VERIFIED' THEN
            v_payout_status := 'HELD_FOR_REVIEW';
        ELSE
            v_payout_status := 'PENDING';
        END IF;

        INSERT INTO public.payouts (
            farmer_id, order_id, amount, status
        ) VALUES (
            v_farmer.farmer_id,
            p_order_id,
            v_farmer.amount,
            v_payout_status
        )
        ON CONFLICT DO NOTHING;

        v_results := v_results || jsonb_build_object(
            'farmer_id', v_farmer.farmer_id,
            'amount', v_farmer.amount,
            'status', v_payout_status,
            'kyc_verified', v_kyc_status = 'VERIFIED'
        );
    END LOOP;

    IF NOT v_has_rows THEN
        RETURN jsonb_build_object('order_id', p_order_id, 'released', false,
                                  'reason', 'no_farmer_items');
    END IF;

    -- Audit chain: ESCROW_RELEASE row (DB backstop against double release)
    -- + flip the capture-time hold, when present (F-1).
    INSERT INTO public.escrow_ledger (
        order_id, type, amount, status, metadata
    ) VALUES (
        p_order_id,
        'ESCROW_RELEASE',
        (SELECT COALESCE(SUM((v->>'amount')::BIGINT), 0) FROM jsonb_array_elements(v_results) v),
        'RELEASED',
        jsonb_build_object('farmer_breakdown', v_results)
    )
    ON CONFLICT (order_id) WHERE type = 'ESCROW_RELEASE' DO NOTHING;

    RETURN jsonb_build_object(
        'order_id', p_order_id,
        'released', true,
        'replayed', false,
        'farmers', v_results
    );
END;
$$;

-- Privilege lockdown via catalog enumeration (AGENTS.md §2/§3, r242): no
-- static signature — every deployed overload of this RPC (drifted or not)
-- is revoked from PUBLIC/anon/authenticated and granted to service_role.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid,
           p.proname,
           pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'release_escrow_for_order'
  LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated',
      r.proname, r.args
    );
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION public.%I(%s) TO service_role',
      r.proname, r.args
    );
  END LOOP;
END
$$;
