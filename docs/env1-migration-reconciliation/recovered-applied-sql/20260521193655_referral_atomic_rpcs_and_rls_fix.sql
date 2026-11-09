-- RECOVERED: applied SQL for remote-ledger entry 20260521193655 (ledger name: referral_atomic_rpcs_and_rls_fix)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- 1.1 Atomically increment referral_codes.times_used
CREATE OR REPLACE FUNCTION public.increment_referral_times_used(p_referral_code_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.referral_codes
    SET times_used = times_used + 1
    WHERE id = p_referral_code_id;
END;
$$;

-- 1.2 Atomically upsert referral_balance
CREATE OR REPLACE FUNCTION public.upsert_referral_balance(p_customer_id UUID, p_amount NUMERIC)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    INSERT INTO public.referral_balance (customer_id, balance, updated_at)
    VALUES (p_customer_id, p_amount, now())
    ON CONFLICT (customer_id)
    DO UPDATE SET
        balance = public.referral_balance.balance + p_amount,
        updated_at = now();
END;
$$;

-- 1.3 Atomically deduct referral balance with row-level lock
CREATE OR REPLACE FUNCTION public.deduct_referral_balance(p_customer_id UUID, p_amount NUMERIC)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_current_balance NUMERIC;
    v_deduct_amount NUMERIC;
BEGIN
    SELECT balance INTO v_current_balance
    FROM public.referral_balance
    WHERE customer_id = p_customer_id
    FOR UPDATE;

    IF v_current_balance IS NULL OR v_current_balance <= 0 THEN
        RETURN 0;
    END IF;

    v_deduct_amount := LEAST(p_amount, v_current_balance);

    UPDATE public.referral_balance
    SET
        balance = balance - v_deduct_amount,
        updated_at = now()
    WHERE customer_id = p_customer_id;

    RETURN v_deduct_amount;
END;
$$;
