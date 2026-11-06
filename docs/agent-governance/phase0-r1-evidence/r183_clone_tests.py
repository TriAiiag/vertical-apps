#!/usr/bin/env python3
"""r183 — WO-BF-001 Correction Round: disposable-clone reproduction tests.

Test 1 (PAY-N19 reopen)  : KYC-revocation race vs PR #142 settle_payout_tcs
                           (function body extracted VERBATIM from
                           pr142:supabase/migrations/20261104000002_wo_e_queue_kyc_boundary.sql)
  S1: real #142 fn — concurrent UNCOMMITTED revocation; settle proceeds on stale
      VERIFIED read, completes PROCESSED after revocation commits.
  S2: statement-level mirror of the exact interleaving GPT specified
      (lock payout -> read VERIFIED -> [T2: revoke+SUSPENDED, commit] -> settle commit).
  S3: fixed gate 3b (KYC read gains FOR SHARE) — same interleave now blocks and
      lands HELD_FOR_REVIEW (kyc_hold).

Test 2 (F-14 new finding): direct authenticated process_checkout RPC
                           (function body extracted VERBATIM from
                           origin/main:supabase/migrations/20261021200000_p0_1_fractional_quantity_and_escrow_rounding.sql)
  Auth stub (auth.uid/auth.jwt), real REVOKE/GRANT, roles anon/authenticated/service_role,
  real orders payment_status CHECK vocabulary (20261103000000). Call the RPC under
  SET ROLE authenticated with fabricated total / price_locked / PAID status.

Discipline: LOCAL DISPOSABLE pgserver ONLY. No production access, no Supabase, no writes
outside this sandbox. Source refs are pinned (see REF_* constants) and re-verified by the
caller before this script runs.
"""
import json
import re
import sys
import threading
import time
import traceback

import psycopg2
import pgserver

CLONE_DIR = "/home/z/my-project/r183-work/clone"
SETTLE_SQL = f"{CLONE_DIR}/settle_fn.sql"
CHECKOUT_SQL = f"{CLONE_DIR}/checkout_fn.sql"
RESULTS = {}

# ---------------------------------------------------------------- helpers
def q(conn, sql, params=None, fetch=True):
    with conn.cursor() as cur:
        cur.execute(sql, params)
        if fetch and cur.description is not None:
            return cur.fetchall()
        return None

def extract_settle(sql_text):
    start = sql_text.index("CREATE OR REPLACE FUNCTION public.settle_payout_tcs(")
    end = sql_text.index("\n$$;", start) + len("\n$$;")
    return sql_text[start:end]

def extract_settle_fixed(sql_text):
    """Fixed variant: the ONLY change is FOR SHARE on the gate-3b KYC read."""
    fn = extract_settle(sql_text)
    old = ("  SELECT f.payout_kyc_status\n  INTO v_kyc_status\n"
           "  FROM public.farmers f\n  WHERE f.id = v_payout.farmer_id;")
    new = ("  SELECT f.payout_kyc_status\n  INTO v_kyc_status\n"
           "  FROM public.farmers f\n  WHERE f.id = v_payout.farmer_id\n"
           "  FOR SHARE;  -- r183 fix under test: serialize against concurrent KYC mutation")
    assert old in fn, "gate-3b pattern not found for FOR SHARE patch"
    return fn.replace(old, new)

def extract_checkout(sql_text):
    start = sql_text.index("CREATE OR REPLACE FUNCTION public.process_checkout(")
    end_marker = "GRANT EXECUTE ON FUNCTION public.process_checkout TO authenticated, service_role;"
    end = sql_text.index(end_marker) + len(end_marker)
    return sql_text[start:end]

def log(name, msg):
    print(f"[{name}] {msg}", flush=True)

# ---------------------------------------------------------------- schema DDL
SCHEMA_SETTLE = """
CREATE TABLE public.farmers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_kyc_status text,
  cumulative_turnover bigint NOT NULL DEFAULT 0
);
CREATE TABLE public.payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id uuid NOT NULL REFERENCES public.farmers(id),
  order_id uuid,
  amount bigint NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  tcs_amount bigint,
  net_amount bigint,
  retry_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  error_message text,
  processed_at timestamptz
);
CREATE TABLE public.tcs_remittance_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id uuid,
  payout_id text,
  tcs_amount bigint,
  gross_amount bigint,
  net_payout bigint,
  cumulative_turnover bigint,
  financial_year text,
  financial_quarter text,
  rate_applied numeric(5,4),
  pan_provided boolean,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tcs_payout_partial_uq
  ON public.tcs_remittance_log (payout_id) WHERE payout_id IS NOT NULL;
"""

SCHEMA_CHECKOUT = """
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN
    CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT '11111111-1111-1111-1111-111111111111'::uuid $$;
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb
  LANGUAGE sql STABLE AS
  $$ SELECT '{"phone":"919000000001","name":"Clone Attacker","user_metadata":{"full_name":"Clone Attacker"}}'::jsonb $$;
CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE,
  full_name text,
  phone_number text UNIQUE,
  address text,
  total_orders int NOT NULL DEFAULT 0,
  total_spent bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid,
  customer_name text,
  customer_phone text,
  customer_address text,
  total_amount integer,
  farmer_tip integer,
  razorpay_order_id text,
  request_ip text,
  cluster_id uuid,
  payment_method text,
  payment_status text,
  idempotency_key text,
  coupon_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_payment_status_allowed CHECK (payment_status IN (
    'COD_PENDING', 'COD_PAID', 'PENDING', 'PAID',
    'FAILED', 'REFUNDED', 'REFUND_INITIATED', 'PARTIALLY_REFUNDED'))
);
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text,
  price_paise integer NOT NULL,
  available_quantity numeric NOT NULL DEFAULT 0,
  stock_available boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  farmer_id uuid
);
CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES public.orders(id),
  product_id uuid REFERENCES public.products(id),
  product_name text,
  quantity numeric,
  price_locked integer
);
CREATE TABLE public.discount_codes (code text PRIMARY KEY, current_uses int NOT NULL DEFAULT 0);
CREATE TABLE public.discount_code_uses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text, order_id uuid, customer_phone text
);
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.customers, public.orders, public.order_items,
  public.products TO authenticated;
"""

def main():
    settle_src = open(SETTLE_SQL).read()
    checkout_src = open(CHECKOUT_SQL).read()
    fn_settle = extract_settle(settle_src)
    fn_settle_fixed = extract_settle_fixed(settle_src)
    fn_checkout = extract_checkout(checkout_src)
    log("boot", f"settle fn {len(fn_settle)}B | fixed {len(fn_settle_fixed)}B | checkout fn {len(fn_checkout)}B")

    srv = pgserver.get_server(f"{CLONE_DIR}/pgdata")
    uri = srv.get_uri()
    log("boot", f"disposable pgserver up: {re.sub(r'://[^@]+@', '://***@', uri)}")

    admin = psycopg2.connect(uri)
    admin.autocommit = True
    ver = q(admin, "SELECT version()")[0][0]
    log("boot", ver)

    try:
        # ================= TEST 1: PAY-N19 =================
        q(admin, "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;")
        q(admin, SCHEMA_SETTLE)
        q(admin, fn_settle)  # verbatim PR #142 function
        log("T1", "schema + verbatim #142 settle_payout_tcs installed")

        def seed():
            q(admin, "TRUNCATE public.tcs_remittance_log, public.payouts, public.farmers CASCADE")
            q(admin, "INSERT INTO public.farmers (id, payout_kyc_status, cumulative_turnover) "
                     "VALUES ('33333333-3333-3333-3333-333333333333', 'VERIFIED', 400000)")
            q(admin, "INSERT INTO public.payouts (id, farmer_id, amount, status) "
                     "VALUES ('44444444-4444-4444-4444-444444444444', "
                     "'33333333-3333-3333-3333-333333333333', 100000, 'PENDING')")

        SETTLE_ARGS = dict(
            p_payout_id="44444444-4444-4444-4444-444444444444",
            p_gross_amount=100000, p_tcs_amount=1000, p_net_amount=99000,
            p_cumulative_turnover=500000, p_financial_year="2026-27",
            p_financial_quarter="Q1", p_rate_applied=0.01, p_pan_provided=True)

        # ---- S1: real #142 fn vs concurrent UNCOMMITTED revocation
        seed()
        t0 = time.time()
        B = psycopg2.connect(uri)          # revoker session
        A = psycopg2.connect(uri)          # settle session
        cur_b = B.cursor(); cur_a = A.cursor()
        cur_b.execute("BEGIN")
        cur_b.execute("UPDATE public.farmers SET payout_kyc_status='SUSPENDED' "
                      "WHERE id='33333333-3333-3333-3333-333333333333'")
        log("S1", f"t+{time.time()-t0:.2f}s B: revocation applied (UNCOMMITTED, holds farmers row lock)")

        a_result, a_err = {}, None
        def run_a():
            nonlocal a_result, a_err
            try:
                cur_a.execute("SELECT public.settle_payout_tcs("
                              "p_payout_id:=%(p_payout_id)s, p_gross_amount:=%(p_gross_amount)s, "
                              "p_tcs_amount:=%(p_tcs_amount)s, p_net_amount:=%(p_net_amount)s, "
                              "p_cumulative_turnover:=%(p_cumulative_turnover)s, "
                              "p_financial_year:=%(p_financial_year)s, "
                              "p_financial_quarter:=%(p_financial_quarter)s, "
                              "p_rate_applied:=%(p_rate_applied)s, p_pan_provided:=%(p_pan_provided)s)",
                              SETTLE_ARGS)
                a_result = cur_a.fetchone()[0]
                A.commit()
            except Exception as e:
                a_err = repr(e)
        th = threading.Thread(target=run_a); th.start()
        time.sleep(1.2)
        log("S1", f"t+{time.time()-t0:.2f}s A (settle) still running: {th.is_alive()} "
                 f"(blocked mid-function => KYC decision already made on stale value)")
        B.commit()
        log("S1", f"t+{time.time()-t0:.2f}s B: revocation COMMITTED (SUSPENDED)")
        th.join(timeout=15)
        log("S1", f"t+{time.time()-t0:.2f}s A returned: {json.dumps(a_result)} err={a_err}")
        payout_st = q(admin, "SELECT status FROM public.payouts WHERE id='44444444-4444-4444-4444-444444444444'")[0][0]
        farmer_st = q(admin, "SELECT payout_kyc_status FROM public.farmers")[0][0]
        tcs_n = q(admin, "SELECT count(*) FROM public.tcs_remittance_log")[0][0]
        RESULTS["S1"] = dict(settle_returns=a_result, err=a_err, payout_status=payout_st,
                             farmer_kyc=farmer_st, tcs_rows=tcs_n,
                             verdict="RACE-CONFIRMED" if payout_st == "PROCESSED" and farmer_st == "SUSPENDED"
                                     else "not-reproduced")
        log("S1", f"VERDICT: {RESULTS['S1']['verdict']} — payout={payout_st} farmer_kyc={farmer_st} tcs_rows={tcs_n}")
        A.close(); B.close()

        # ---- S2: statement-level mirror (GPT's exact 3-step interleave)
        seed()
        A = psycopg2.connect(uri); B = psycopg2.connect(uri)
        ca, cb = A.cursor(), B.cursor()
        ca.execute("BEGIN")
        ca.execute("SELECT * FROM public.payouts WHERE id='44444444-4444-4444-4444-444444444444' FOR UPDATE")
        ca.execute("SELECT payout_kyc_status FROM public.farmers WHERE id='33333333-3333-3333-3333-333333333333'")
        read_val = ca.fetchone()[0]
        log("S2", f"A: payout locked (FOR UPDATE), KYC read -> {read_val} (NO farmer-row lock taken)")
        cb.execute("BEGIN")
        cb.execute("UPDATE public.farmers SET payout_kyc_status='SUSPENDED' "
                   "WHERE id='33333333-3333-3333-3333-333333333333'")
        B.commit()
        log("S2", "B: SUSPENDED committed while A's transaction open (A unblocked, not serialized)")
        ca.execute("UPDATE public.payouts SET status='PROCESSED', tcs_amount=1000, net_amount=99000 "
                   "WHERE id='44444444-4444-4444-4444-444444444444'")
        A.commit()
        payout_st = q(admin, "SELECT status FROM public.payouts")[0][0]
        farmer_st = q(admin, "SELECT payout_kyc_status FROM public.farmers")[0][0]
        RESULTS["S2"] = dict(kyc_read_by_A=read_val, payout_status=payout_st, farmer_kyc=farmer_st,
                             verdict="RACE-CONFIRMED" if payout_st == "PROCESSED" and farmer_st == "SUSPENDED"
                                     else "not-reproduced")
        log("S2", f"VERDICT: {RESULTS['S2']['verdict']} — settle committed PROCESSED with farmer={farmer_st}")
        A.close(); B.close()

        # ---- S3: FIXED gate 3b (FOR SHARE) vs same interleave
        q(admin, fn_settle_fixed)
        log("S3", "fixed settle_payout_tcs installed (gate 3b KYC read: FOR SHARE)")
        seed()
        t0 = time.time()
        B = psycopg2.connect(uri); A = psycopg2.connect(uri)
        cb, ca = B.cursor(), A.cursor()
        cb.execute("BEGIN")
        cb.execute("UPDATE public.farmers SET payout_kyc_status='SUSPENDED' "
                   "WHERE id='33333333-3333-3333-3333-333333333333'")
        a_result, a_err = {}, None
        def run_a3():
            nonlocal a_result, a_err
            try:
                ca.execute("SELECT public.settle_payout_tcs("
                           "p_payout_id:=%(p_payout_id)s, p_gross_amount:=%(p_gross_amount)s, "
                           "p_tcs_amount:=%(p_tcs_amount)s, p_net_amount:=%(p_net_amount)s, "
                           "p_cumulative_turnover:=%(p_cumulative_turnover)s, "
                           "p_financial_year:=%(p_financial_year)s, p_financial_quarter:=%(p_financial_quarter)s, "
                           "p_rate_applied:=%(p_rate_applied)s, p_pan_provided:=%(p_pan_provided)s)",
                           SETTLE_ARGS)
                a_result = ca.fetchone()[0]
                A.commit()
            except Exception as e:
                a_err = repr(e)
        th = threading.Thread(target=run_a3); th.start()
        time.sleep(1.2)
        log("S3", f"t+{time.time()-t0:.2f}s A blocked at gate 3b FOR SHARE: {th.is_alive()}")
        B.commit()
        log("S3", f"t+{time.time()-t0:.2f}s B: revocation COMMITTED (SUSPENDED)")
        th.join(timeout=15)
        log("S3", f"t+{time.time()-t0:.2f}s A returned: {json.dumps(a_result)} err={a_err}")
        payout_st = q(admin, "SELECT status FROM public.payouts")[0][0]
        farmer_st = q(admin, "SELECT payout_kyc_status FROM public.farmers")[0][0]
        tcs_n = q(admin, "SELECT count(*) FROM public.tcs_remittance_log")[0][0]
        RESULTS["S3"] = dict(settle_returns=a_result, err=a_err, payout_status=payout_st,
                             farmer_kyc=farmer_st, tcs_rows=tcs_n,
                             verdict="FIX-EFFECTIVE" if payout_st == "HELD_FOR_REVIEW" and tcs_n == 0
                                     else "fix-ineffective")
        log("S3", f"VERDICT: {RESULTS['S3']['verdict']} — payout={payout_st} farmer_kyc={farmer_st} tcs_rows={tcs_n}")
        A.close(); B.close()

        # ================= TEST 2: F-14 =================
        q(admin, "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;")
        q(admin, SCHEMA_CHECKOUT)
        q(admin, fn_checkout)  # verbatim function + REVOKE/GRANT
        log("T2", "schema + verbatim process_checkout installed (with real GRANT to authenticated)")

        q(admin, "INSERT INTO public.products (id, name, price_paise, available_quantity, farmer_id) "
                 "VALUES ('55555555-5555-5555-5555-555555555555', 'Turmeric 500g', 50000, 10, "
                 "'33333333-3333-3333-3333-333333333333')")
        # pre-call state
        pre = q(admin, "SELECT price_paise, available_quantity FROM public.products")[0]
        log("T2", f"canonical product: price_paise={pre[0]} (= Rs.500.00), stock={pre[1]}")

        # direct RPC as authenticated with FULLY FABRICATED money values
        A = psycopg2.connect(uri)
        ca = A.cursor()
        ca.execute("SET ROLE authenticated")
        t0 = time.time()
        ca.execute("""
            SELECT public.process_checkout(
              p_total_amount       := 1,
              p_farmer_tip         := 0,
              p_razorpay_order_id  := NULL,
              p_request_ip         := '203.0.113.66',
              p_cluster_id         := NULL,
              p_payment_method     := 'RAZORPAY',
              p_payment_status     := 'PAID',
              p_idempotency_key    := NULL,
              p_discount_code      := NULL,
              p_items := jsonb_build_array(jsonb_build_object(
                  'product_id',  '55555555-5555-5555-5555-555555555555',
                  'quantity',    2,
                  'price_locked', 0,
                  'name',        'Turmeric 500g'))
            )""")
        order_id = ca.fetchone()[0]
        A.commit()
        log("T2", f"direct RPC under SET ROLE authenticated SUCCEEDED in {time.time()-t0:.2f}s -> order {order_id}")

        row = q(admin, "SELECT total_amount, payment_status, payment_method FROM public.orders")[0]
        items = q(admin, "SELECT product_name, quantity, price_locked FROM public.order_items")
        prod = q(admin, "SELECT price_paise, available_quantity FROM public.products")[0]
        cust = q(admin, "SELECT total_orders, total_spent FROM public.customers")[0]
        RESULTS["F14"] = dict(
            rpc_executed_under="authenticated", order_id=str(order_id),
            order_total=row[0], order_payment_status=row[1], order_payment_method=row[2],
            items=[dict(name=i[0], qty=float(i[1]), price_locked=i[2]) for i in items],
            canonical_price_paise=pre[0], stock_before=pre[1], stock_after=prod[1],
            customer_total_orders=cust[0], customer_total_spent=cust[1],
            verdict="TRUST-GAP-CONFIRMED" if row[0] == 1 and row[1] == "PAID" and items[0][2] == 0
                    else "not-reproduced")
        log("T2", f"order: total_amount={row[0]} paise, payment_status={row[1]} (fabricated, accepted)")
        log("T2", f"order_items: {items} — price_locked=0 vs canonical {pre[0]} paise")
        log("T2", f"inventory: {pre[1]} -> {prod[1]} (real decrement); customers.total_spent=+{cust[1]}")
        log("T2", f"VERDICT: {RESULTS['F14']['verdict']}")
        A.close()

        # anon must NOT execute (boundary check)
        A = psycopg2.connect(uri); ca = A.cursor()
        ca.execute("SET ROLE anon")
        try:
            ca.execute("SELECT public.process_checkout(p_total_amount:=1)")
            anon_exec = "EXECUTED (unexpected!)"
        except psycopg2.errors.InsufficientPrivilege as e:
            anon_exec = f"denied ({str(e).strip()[:60]})"
        RESULTS["F14_anon"] = anon_exec
        log("T2", f"anon direct call: {anon_exec}")
        A.close()

    finally:
        with open(f"{CLONE_DIR}/results.json", "w") as f:
            json.dump(RESULTS, f, indent=2, default=str)
        log("done", f"results -> {CLONE_DIR}/results.json")
        try:
            srv.cleanup()
        except Exception:
            pass

if __name__ == "__main__":
    main()
