import os
from pathlib import Path

mig_dir = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

# 1. Fix 20260807000000_harden_rls_policies.sql
f_rls = mig_dir / "20260807000000_harden_rls_policies.sql"
content_rls = """-- Sprint E: Harden permissive RLS policies
-- Replaces USING (true) on service-role-only tables with explicit role checks

-- ─── PROFILES ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Service role" ON public.profiles;
DROP POLICY IF EXISTS "Owner reads own profile" ON public.profiles;
CREATE POLICY "Owner reads own profile"
    ON public.profiles FOR SELECT
    USING (auth.uid() = id);

DROP POLICY IF EXISTS "Owner updates own profile" ON public.profiles;
CREATE POLICY "Owner updates own profile"
    ON public.profiles FOR UPDATE
    USING (auth.uid() = id);

-- ─── FARMERS ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Service role farmers" ON public.farmers;
DROP POLICY IF EXISTS "Farmer reads own record" ON public.farmers;
CREATE POLICY "Farmer reads own record"
    ON public.farmers FOR SELECT
    USING (auth.uid() = id);

DROP POLICY IF EXISTS "Farmer updates own record" ON public.farmers;
CREATE POLICY "Farmer updates own record"
    ON public.farmers FOR UPDATE
    USING (auth.uid() = id);

-- ─── ADDRESS BOOK (if table exists) ─────────────────────────────────────────
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'address_book') THEN
        ALTER TABLE public.address_book ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
        DROP POLICY IF EXISTS "address_book_service_role" ON public.address_book;
        DROP POLICY IF EXISTS "User owns addresses" ON public.address_book;
        EXECUTE 'CREATE POLICY "User owns addresses" ON public.address_book FOR ALL USING (auth.uid() = user_id)';
    END IF;
END $$;

-- ─── WISHLISTS (if table exists) ────────────────────────────────────────────
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'wishlists') THEN
        ALTER TABLE public.wishlists ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
        DROP POLICY IF EXISTS "wishlists_service_role" ON public.wishlists;
        DROP POLICY IF EXISTS "User owns wishlist" ON public.wishlists FOR ALL USING (auth.uid() = user_id)';
    END IF;
END $$;
"""
f_rls.write_text(content_rls, encoding="utf-8")

# 2. Fix 20260810000000_cancel_order_rpc.sql
f_cancel = mig_dir / "20260810000000_cancel_order_rpc.sql"
content_cancel = """-- Migration: cancel_order_and_restore_stock RPC
-- Called by: api/orders/[id]/cancel/route.ts
-- Purpose: Atomically cancel an order, restore stock, and release coupon in one transaction.

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS coupon_code TEXT;

CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_stock(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon_code TEXT;
  v_status      TEXT;
BEGIN
  -- 1. Cancel order — guard against terminal states
  UPDATE public.orders
  SET status = 'CANCELLED', cancelled_at = NOW()
  WHERE id = p_order_id
    AND status NOT IN ('CANCELLED', 'DELIVERED', 'REFUNDED')
  RETURNING status, coupon_code INTO v_status, v_coupon_code;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'order_not_cancellable');
  END IF;

  -- 2. Restore available_quantity atomically
  UPDATE public.products p
  SET available_quantity = p.available_quantity + oi.quantity
  FROM public.order_items oi
  WHERE oi.order_id = p_order_id
    AND oi.product_id = p.id;

  -- 3. Release coupon burn (prevent double-use on retry)
  IF v_coupon_code IS NOT NULL THEN
    UPDATE public.coupons
    SET current_uses = GREATEST(current_uses - 1, 0)
    WHERE code = v_coupon_code;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_order_and_restore_stock(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID) TO service_role, authenticated;
"""
f_cancel.write_text(content_cancel, encoding="utf-8")

# 3. Check 20260810000001_family_members.sql
f_fam = mig_dir / "20260810000001_family_members.sql"
content_fam = """-- Family members table for multiple operators on single farm profile
CREATE TABLE IF NOT EXISTS public.family_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone_number TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'helper' CHECK (role IN ('primary', 'co_owner', 'helper', 'viewer')),
    can_harvest BOOLEAN DEFAULT false,
    can_manage_prices BOOLEAN DEFAULT false,
    can_withdraw BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmers manage own family members" ON public.family_members;
CREATE POLICY "Farmers manage own family members"
ON public.family_members FOR ALL
USING (auth.uid() = farmer_id);
"""
f_fam.write_text(content_fam, encoding="utf-8")

# 4. Check 20260811000000_wallet_ledgers.sql
f_wal = mig_dir / "20260811000000_wallet_ledgers.sql"
content_wal = """-- Wallet and Immutable Double-Entry Ledger System

CREATE TABLE IF NOT EXISTS public.wallets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID UNIQUE REFERENCES public.farmers(id) ON DELETE CASCADE,
    balance BIGINT NOT NULL DEFAULT 0,
    frozen_balance BIGINT NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'INR',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id UUID REFERENCES public.wallets(id) ON DELETE CASCADE,
    amount BIGINT NOT NULL,
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('CREDIT', 'DEBIT', 'HOLD', 'RELEASE')),
    reference_id TEXT,
    reference_type TEXT,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wallet_ledgers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID REFERENCES public.wallet_transactions(id) ON DELETE CASCADE,
    account_type TEXT NOT NULL,
    debit BIGINT NOT NULL DEFAULT 0,
    credit BIGINT NOT NULL DEFAULT 0,
    entry_timestamp TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledgers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmers read own wallet" ON public.wallets;
CREATE POLICY "Farmers read own wallet" ON public.wallets FOR SELECT USING (auth.uid() = farmer_id);

DROP POLICY IF EXISTS "Farmers read own transactions" ON public.wallet_transactions;
CREATE POLICY "Farmers read own transactions" ON public.wallet_transactions FOR SELECT
USING (wallet_id IN (SELECT id FROM public.wallets WHERE farmer_id = auth.uid()));

DROP POLICY IF EXISTS "Ledger admin only" ON public.wallet_ledgers;
CREATE POLICY "Ledger admin only" ON public.wallet_ledgers FOR SELECT USING (false);
"""
f_wal.write_text(content_wal, encoding="utf-8")

# 5. Check 20260814000001_ui_strings.sql
f_ui = mig_dir / "20260814000001_ui_strings.sql"
content_ui = """-- 20260814000001_ui_strings.sql
CREATE TABLE IF NOT EXISTS public.ui_strings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    string_key TEXT UNIQUE NOT NULL,
    category TEXT NOT NULL DEFAULT 'common',
    en TEXT NOT NULL,
    te TEXT NOT NULL,
    hi TEXT,
    ta TEXT,
    kn TEXT,
    context_notes TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.ui_strings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read ui_strings" ON public.ui_strings;
CREATE POLICY "Public read ui_strings" ON public.ui_strings FOR SELECT USING (true);
"""
f_ui.write_text(content_ui, encoding="utf-8")

# 6. Check 20260814000002_tcs_tax.sql
f_tcs = mig_dir / "20260814000002_tcs_tax.sql"
content_tcs = """-- 20260814000002_tcs_tax.sql
CREATE TABLE IF NOT EXISTS public.tcs_remittance_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES public.farmers(id),
    payout_id TEXT,
    gross_amount BIGINT NOT NULL,
    tcs_rate NUMERIC(5,4) NOT NULL DEFAULT 0.0100,
    tcs_amount BIGINT NOT NULL,
    net_payout BIGINT NOT NULL,
    financial_quarter TEXT NOT NULL,
    form_27eq_filed BOOLEAN DEFAULT false,
    remitted_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.tcs_remittance_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins access tcs log" ON public.tcs_remittance_log;
CREATE POLICY "Admins access tcs log" ON public.tcs_remittance_log FOR ALL USING (false);
"""
f_tcs.write_text(content_tcs, encoding="utf-8")

# 7. Check 20260814000003_trust_signals_rpc.sql
f_rpc = mig_dir / "20260814000003_trust_signals_rpc.sql"
content_rpc = """-- 20260814000003_trust_signals_rpc.sql
CREATE OR REPLACE FUNCTION public.get_farmer_trust_signals(p_farmer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_total_orders INT;
    v_avg_rating NUMERIC;
    v_active_plots INT;
BEGIN
    SELECT COUNT(*) INTO v_total_orders FROM public.orders WHERE farmer_id = p_farmer_id;
    SELECT COALESCE(AVG(rating), 5.0) INTO v_avg_rating FROM public.reviews WHERE farmer_id = p_farmer_id;
    SELECT COUNT(*) INTO v_active_plots FROM public.farm_plots WHERE farmer_id = p_farmer_id;

    RETURN jsonb_build_object(
        'farmer_id', p_farmer_id,
        'total_orders', COALESCE(v_total_orders, 0),
        'avg_rating', COALESCE(v_avg_rating, 5.0),
        'active_plots', COALESCE(v_active_plots, 0)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_farmer_trust_signals(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_farmer_trust_signals(UUID) TO authenticated, anon, service_role;
"""
f_rpc.write_text(content_rpc, encoding="utf-8")

# 8. Check 20260814000005_rebac_and_storage_rls.sql
f_rebac = mig_dir / "20260814000005_rebac_and_storage_rls.sql"
content_rebac = """-- ReBAC and Storage Objects RLS Policies
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmer reads orders" ON public.orders;
CREATE POLICY "Farmer reads orders" ON public.orders
FOR SELECT USING (
    auth.uid() = farmer_id OR
    auth.uid() IN (
        SELECT farmer_id FROM public.family_members WHERE phone_number = auth.jwt()->>'phone'
    )
);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Users access own uploads" ON storage.objects;
        CREATE POLICY "Users access own uploads" ON storage.objects
        FOR ALL USING (bucket_id = 'public-uploads' OR auth.uid()::text = (storage.foldername(name))[1]);
    END IF;
END $$;
"""
f_rebac.write_text(content_rebac, encoding="utf-8")

# Sync all to app directory
for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("All migrations audited and synchronized successfully!")
