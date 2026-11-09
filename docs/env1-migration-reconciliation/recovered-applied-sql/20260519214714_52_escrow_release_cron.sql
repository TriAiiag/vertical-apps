-- RECOVERED: applied SQL for remote-ledger entry 20260519214714 (ledger name: 52_escrow_release_cron)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- Jayeone OS: Escrow Release and Wallet Credit (v52.0)
-- This function processes matured escrow holds and credits the respective farmers' wallets.

CREATE OR REPLACE FUNCTION release_matured_escrows()
RETURNS TABLE (
    released_count INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    hold_record RECORD;
    v_farmer_user_id UUID;
    v_wallet_id UUID;
    v_count INTEGER := 0;
BEGIN
    -- Find all escrow holds that have matured and have not yet been released or refunded
    FOR hold_record IN
        SELECT w1.id, w1.farmer_id, w1.order_id, w1.amount, w1.transaction_type, w1.razorpay_transfer_id
        FROM public.wallet_ledgers w1
        WHERE w1.transaction_type IN ('ESCROW_HOLD', 'FARMER_TIP_CREDIT')
          AND w1.scheduled_release_at <= NOW()
          AND NOT EXISTS (
              SELECT 1 FROM public.wallet_ledgers w2
              WHERE w2.order_id = w1.order_id
                AND w2.farmer_id = w1.farmer_id
                AND w2.transaction_type IN ('ESCROW_RELEASE', 'ESCROW_REFUND')
          )
    LOOP
        -- 1. Insert release entry in the ledger (append-only)
        INSERT INTO public.wallet_ledgers (
            farmer_id,
            order_id,
            amount,
            transaction_type,
            scheduled_release_at,
            razorpay_transfer_id
        ) VALUES (
            hold_record.farmer_id,
            hold_record.order_id,
            hold_record.amount,
            'ESCROW_RELEASE',
            NOW(),
            hold_record.razorpay_transfer_id
        );

        -- 2. Fetch the user_id of the farmer to credit their wallet
        SELECT user_id INTO v_farmer_user_id
        FROM public.farmers
        WHERE id = hold_record.farmer_id;

        IF v_farmer_user_id IS NOT NULL THEN
            -- Find or create wallet for this farmer user
            INSERT INTO public.wallets (customer_id, currency)
            VALUES (v_farmer_user_id, 'INR')
            ON CONFLICT (customer_id) DO UPDATE SET currency = 'INR'
            RETURNING id INTO v_wallet_id;

            -- Insert a wallet transaction crediting the farmer's balance
            INSERT INTO public.wallet_transactions (
                wallet_id,
                amount,
                transaction_type,
                reference_order_id,
                description
            ) VALUES (
                v_wallet_id,
                hold_record.amount,
                'CREDIT',
                hold_record.order_id,
                'Escrow payout released successfully for Order: ' || COALESCE(hold_record.order_id::text, 'Direct Payout')
            );
        END IF;

        v_count := v_count + 1;
    END LOOP;

    RETURN QUERY SELECT v_count;
END;
$$;

COMMENT ON FUNCTION release_matured_escrows() IS
  'Finds and processes matured escrow holds, creating ledger releases and crediting farmer wallets.';
