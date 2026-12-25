"""
test_r464_oracle_source.py — R464 Z/GLM test-only oracle, SOURCE AXIS (no DB, no HTTP)

Work order: R464 owner-authorized test-only draft PR.
Dispatch:   #144/7094988262 (Z six-fix + one test-only draft PR),
            master owner decision #103/7094972882 (OD-1, OD-2, stop lines),
            Antigravity F1-F6 corrections #143/7089540565.

This module is the SOURCE-EXECUTABLE half of the corrected R461/R463 oracle.
It pins, at source level, the OD-1/OD-2/F1-F6 target contracts against the
repository tree it is shipped in. Tests that FAIL on current main are the
expected RED-FIRST findings (see EXPECTED_RED_ON_MAIN); they must NOT be
xfailed or skipped into green — the dispatch explicitly forbids faking green.

 Corrections applied here vs Z R463-A (#144/7089323424):
  F1  OA-F3 split: raw public.orders farmer SELECT stays DENIED forever
      (OD-2); seller line visibility is the order_items concern (OA-F3b).
  F2  OA-C5 corrected: orders.farmer_id IS NULL after checkout is the
      multi-farmer header CONTRACT, not a defect (test_s20 pins it green).
  F3  OA-H3 corrected: whole-cart totalAmount invariance is NON-trivially
      RED today (mutating a co-seller line changes the seller-visible total).
  F4  OA-G2 corrected: phone-only minimal tracking is NOT GREEN — OD-1
      disallows leaking order existence/UUID/status/time without proof.
  F5  OA-X1 split: own-row farmers.user_id rebind (RED, id-space policy
      without WITH CHECK) vs victim-row takeover (GREEN — denied by the
      effective policy set); profiles.role: trigger leg GREEN (trigger
      exists), ACL/layering leg RED (no column restriction).
  F6  OA-N2 moved to test_r464_negative_controls.py: required-table
      absence must FAIL RED, never NOT-RUN; only the five predeclared
      PG15 extension-dependent tables may be NOT-RUN on a PG15 profile,
      and PG15 is never claimed as PG17 parity.

 Evidence discipline (repo AGENTS): every claim below is SOURCE-verified
 (file:line at the branch HEAD this file ships on). No DB, no HTTP, no
 PostgREST execution occurred in this module's axis; runtime claims live in
 the SQL/HTTP sibling modules behind fail-closed gates.

 R465-A revision (owner-authorized D1-D6 correction, #189/7098101870;
 Antigravity exact-head register #189/7097335578):
   D1  s03/s04/s05 rewritten as BEHAVIOR-linked assertions (pagination-
       complete own-lines fetch, masked customerDisplay via a masking
       helper, own-lines filter by membership OR relational
       products.farmer_id) so valid Codex Cut 4 (#188) code passes instead
       of tripping implementation-signature bans (.limit( / maskName /
       .in("product_id").
   D5  s13/s16/s17/s18 now emulate the EFFECTIVE final policy state
       across the ordered forward-only migration chain (later DROP/
       CREATE overrides earlier; DB Protocol §7) instead of banning
       historical SQL — a compliant forward-only hardening migration can
       now flip them green.

 Self-contained by design (mirrors test_phase4_security.py): no conftest
 dependency, no custom pytest marker (avoids shared-file edits; the
 EXPECTED_RED_ON_MAIN manifest below is the machine-readable red-first
 declaration the dispatch asked the marker to carry).
"""
from __future__ import annotations

import os
import re
from pathlib import Path

import pytest


def _repo_root() -> Path:
    env = os.environ.get("JAYEON_REPO_ROOT")
    if env:
        return Path(env).resolve()
    p = Path(__file__).resolve()
    for parent in p.parents:
        if (parent / ".agents").is_dir() and (parent / "apps").is_dir():
            return parent
    return p.parent


REPO_ROOT = _repo_root()
MIGRATIONS = REPO_ROOT / "supabase" / "migrations"

# Files pinned by this oracle (paths relative to repo root).
FARMER_ORDERS = "apps/os-gateway/src/app/api/farmer/orders/route.ts"
ORDERS_STATUS = "apps/os-gateway/src/app/api/orders/status/route.ts"
TRACK_RICH = "apps/os-gateway/src/app/api/orders/track/public/route.ts"
TRACK_MIN = "apps/os-gateway/src/app/api/public/orders/track/route.ts"
RATE_LIMIT = "apps/os-gateway/src/lib/security/rate-limit.ts"
RECEIPT_TOKEN = "apps/os-gateway/src/lib/security/receipt-token.ts"
RECEIPT_PAGE = "apps/os-gateway/src/app/store/receipt/[id]/page.tsx"
WITH_AUTH = "apps/os-gateway/src/lib/security/with-auth.ts"

MIG_INIT = "20260730000000_init_schema.sql"
MIG_HARDEN = "20260807100000_harden_rls_policies.sql"
MIG_ADVISOR = "20260817000000_security_advisor_hardening.sql"
MIG_REBAC = "20260814000005_rebac_and_storage_rls.sql"
MIG_CONS_RLS = "20260818100003_consolidated_rls_policies.sql"
MIG_CONS_TRG = "20260818100005_consolidated_triggers.sql"
MIG_ADD_RLS = "20260825000000_add_missing_rls.sql"
MIG_CHECKOUT_IDOR = "20260825000001_fix_process_checkout_idor.sql"
MIG_PAYOUTS = "20260823000000_payouts_and_tax_compliance.sql"
MIG_TRUTH = "20261010000002_truth_pass_customer_rls.sql"
MIG_RELEASE = "20260912000000_release_escrow_to_payout.sql"
MIG_FRACTIONAL = "20261021200000_p0_1_fractional_quantity_and_escrow_rounding.sql"


def _read(rel: str) -> str:
    p = REPO_ROOT / rel
    assert p.is_file(), f"R464 oracle: pinned source not found: {p}"
    return p.read_text(encoding="utf-8", errors="ignore")


def _migration(rel: str) -> str:
    p = MIGRATIONS / rel
    assert p.is_file(), f"R464 oracle: pinned migration not found: {p}"
    return p.read_text(encoding="utf-8", errors="ignore")


def _all_migrations() -> dict:
    return {
        f.name: f.read_text(encoding="utf-8", errors="ignore")
        for f in sorted(MIGRATIONS.glob("*.sql"))
    }


def _strip_comments(sql: str) -> str:
    return re.sub(r"--.*$", "", sql, flags=re.MULTILINE)


def _effective_policies(on_target: str) -> dict:
    """D5: emulate the EFFECTIVE final policy state for the table matched
    by `on_target` (a regex fragment for the CREATE/DROP POLICY ... ON
    target) across the ordered forward-only migration chain (files sort
    chronologically by timestamped name). Later files override earlier
    ones: a policy DROPed in a later file is GONE, and a re-CREATE with
    the same name overrides the earlier body. A compliant forward-only
    DB hardening PR (new migration: DROP POLICY + CREATE POLICY) can
    therefore flip the policy pins green without editing history."""
    policies: dict = {}
    for name, sql in _all_migrations().items():
        code = _strip_comments(sql)
        events = []
        for m in re.finditer(
            r"DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?\"([^\"]+)\"\s+ON\s+"
            + on_target,
            code,
            re.I,
        ):
            events.append((m.start(), "drop", m.group(1), ""))
        for m in re.finditer(
            r"CREATE\s+POLICY\s+\"([^\"]+)\"\s+ON\s+" + on_target + r"(.*?);",
            code,
            re.I | re.S,
        ):
            events.append((m.start(), "create", m.group(1), m.group(2)))
        events.sort(key=lambda e: e[0])
        for _pos, kind, pname, body in events:
            if kind == "drop":
                policies.pop(pname, None)
            else:
                policies[pname] = " ".join(body.split())
    return policies


# Expected RED on unchanged main (the dispatch's "expected red on unchanged
# main"). A test listed here that PASSES on main, or a failing test NOT
# listed here, is an oracle defect and must be reconciled in the same
# revision — never papered over.
EXPECTED_RED_ON_MAIN = {
    "test_s01_farmer_orders_omits_whole_cart_total",
    "test_s02_farmer_orders_provides_seller_scoped_subtotal",
    "test_s03_farmer_orders_no_silent_own_line_truncation",
    "test_s06_track_rich_route_proof_gated",
    "test_s07_track_minimal_route_proof_gated",
    "test_s08_rate_limiter_fails_closed_for_authorization",
    "test_s09_receipt_token_domain_separation",
    "test_s10_orders_status_server_resolved_identity",
    "test_s11_receipt_page_owner_gate_id_space",
    "test_s12_farmers_user_id_mutation_guarded",
    "test_s13_farmers_update_policies_carry_with_check",
    "test_s14_profiles_role_column_restriction",
    "test_s17_storage_public_uploads_least_privilege",
    "test_s18_scan_reviews_policy_id_space",
}

EXPECTED_GREEN_ON_MAIN = {
    "test_s04_farmer_orders_masks_buyer_identity",
    "test_s05_farmer_orders_own_lines_only",
    "test_s15_profiles_role_trigger_present",
    "test_s16_farmers_victim_takeover_denied",
    "test_s19_harvest_logs_fail_closed_on_null",
    "test_s20_orders_header_farmer_attribution_contract",
    "test_s21_no_farmer_admitting_orders_select_policy",
    "test_s22_buyer_policy_maps_customer_user_id",
    "test_s23_anon_catalog_active_products",
    "test_s24_payouts_policy_maps_user_id",
    "test_s25_settlement_per_farmer_grouping",
    "test_s26_guest_checkout_rpc_service_role_only",
}


# ─────────────────────────────────────────────────────────────────────────
# OD-2 seller surface (F3 cross-seller total invariance, corrected)
# ─────────────────────────────────────────────────────────────────────────

def test_s01_farmer_orders_omits_whole_cart_total():
    """OD-2: the seller response must not contain the whole-cart
    orders.total_amount (cross-seller revenue inference). Today the route
    selects total_amount and maps it to totalAmount — RED."""
    src = _read(FARMER_ORDERS)
    select_m = re.search(r'\.from\(\s*["\']orders["\']\s*\)\s*\.select\(([^)]*)\)', src)
    assert select_m, "R464: cannot locate the orders select in farmer/orders route"
    assert "total_amount" not in select_m.group(1), (
        "OD-2 VIOLATION (RED): /api/farmer/orders selects orders.total_amount "
        "(whole-cart total). Seller responses must omit whole-cart totals."
    )
    assert "totalAmount" not in src, (
        "OD-2 VIOLATION (RED): /api/farmer/orders returns totalAmount "
        "(whole-cart total) — cross-seller revenue inference."
    )


def test_s02_farmer_orders_provides_seller_scoped_subtotal():
    """OD-2: seller-only integer-paise subtotal covering ALL own lines must
    be present. Absent today — RED."""
    src = _read(FARMER_ORDERS)
    has_subtotal = (
        re.search(r"subtotal", src, re.I) is not None
        or re.search(r"price_locked\s*\*\s*quantity|quantity\s*\*\s*price_locked", src)
        is not None
    )
    assert has_subtotal, (
        "OD-2 VIOLATION (RED): /api/farmer/orders exposes no seller-scoped "
        "subtotal; seller-visible amount must be a complete per-seller "
        "integer-paise subtotal of own lines, not the order total."
    )


def test_s03_farmer_orders_no_silent_own_line_truncation():
    """OD-2 (D1 behavior-linked): the seller-scoped subtotal must cover
    ALL own lines — the own-lines fetch must be pagination-complete. A
    page-size .limit() is acceptable ONLY inside a cursor-advancing loop
    that terminates on an empty page (keyset/offset pagination); a single
    hard-limited batch silently truncates. Today main fetches one
    .limit(200) batch with no loop — RED. Cut 4 (#188) pages own lines
    with a while-loop + .gt("id", cursor) keyset — PASS."""
    src = _read(FARMER_ORDERS)
    cursor_loop = re.search(r"while\s*\(", src) is not None and (
        re.search(r"\.gt\(\s*[\"']", src) is not None
        or re.search(r"\.range\(\s*", src) is not None
    )
    item_stmts = re.findall(
        r"\.from\(\s*[\"']order_items[\"']\s*\)[^;]*;", src, re.S
    )
    assert item_stmts, "R464: cannot locate the order_items query"
    unpaginated = [s for s in item_stmts if ".limit(" in s]
    assert cursor_loop or not unpaginated, (
        "OD-2 VIOLATION (RED): /api/farmer/orders fetches the seller's own "
        "lines in a single hard-limited batch with no cursor-advancing "
        "pagination loop — the seller-scoped subtotal would silently "
        "truncate at the batch boundary."
    )


def test_s04_farmer_orders_masks_buyer_identity():
    """OD-2 allowlist (D1 behavior-linked): the seller response's
    customerDisplay must be produced by a name-masking helper (first
    initial + "***"), never a raw name, and the orders select must not
    include buyer phone/address. The helper's NAME is free to change
    (main: maskName; Cut 4 #188: maskedBuyer) — the pinned behavior is the
    masking, not the identifier. GREEN on main and on #188."""
    src = _read(FARMER_ORDERS)
    mask_m = re.search(r"customerDisplay\s*[:=]\s*(\w+)\s*\(", src)
    assert mask_m, (
        "OD-2 REGRESSION: seller response no longer builds customerDisplay "
        "through a masking helper."
    )
    helper = mask_m.group(1)
    helper_def = re.search(
        r"function\s+" + re.escape(helper) + r"\s*\([^)]*\)\s*(?::[^{]*)?\{(.*?)\n\}",
        src,
        re.S,
    )
    assert helper_def and "***" in helper_def.group(1), (
        f"OD-2 REGRESSION: the customerDisplay helper '{helper}' does not "
        "mask the buyer name (no *** shape)."
    )
    select_m = re.search(r'\.from\(\s*["\']orders["\']\s*\)\s*\.select\(([^)]*)\)', src)
    assert select_m, "R464: cannot locate the orders select in farmer/orders route"
    sel = select_m.group(1)
    assert "customer_phone" not in sel and "customer_address" not in sel, (
        "OD-2 REGRESSION: seller route selects buyer phone or address."
    )


def test_s05_farmer_orders_own_lines_only():
    """OD-2 (D1 behavior-linked): every seller line must be restricted to
    the seller's own products — either by product-id membership against
    the seller's own product ids (main: .in("product_id", ...)) or by a
    relational filter binding products.farmer_id to the resolved farmer
    (Cut 4 #188: products!inner + .eq("products.farmer_id", farmer.id)).
    GREEN on main and on #188."""
    src = _read(FARMER_ORDERS)
    membership = re.search(r'\.in\(\s*["\']product_id["\']', src) is not None
    relational = (
        re.search(r"products!inner", src) is not None
        and re.search(r'\.eq\(\s*["\']products\.farmer_id["\']', src) is not None
    )
    assert membership or relational, (
        "OD-2 REGRESSION: seller route no longer restricts lines to own "
        "products (neither product-id membership nor a products.farmer_id "
        "relational filter is present)."
    )


# ─────────────────────────────────────────────────────────────────────────
# OD-1 guest tracking / receipts (F4 corrected: phone-only is NOT green)
# ─────────────────────────────────────────────────────────────────────────

def test_s06_track_rich_route_proof_gated():
    """OD-1: /api/orders/track/public must not return order data on a
    bare phone: it leaks payment_status, total_amount and items with no
    proof of phone ownership. Today: phone-only lookup — RED (retire or
    gate behind order-scoped signed proof BEFORE the DB lookup)."""
    src = _read(TRACK_RICH)
    assert "customer_phone.eq." not in src, (
        "OD-1 VIOLATION (RED): /api/orders/track/public resolves orders by "
        "caller-supplied phone with no order-scoped signed proof; it returns "
        "payment_status, total_amount and items."
    )


def test_s07_track_minimal_route_proof_gated():
    """OD-1 (F4 correction): the 'minimal' tracker is NOT green — returning
    order existence, UUID, status and timestamps on a bare phone is
    disallowed. Proof must precede any privileged order lookup — RED."""
    src = _read(TRACK_MIN)
    assert "customer_phone.eq." not in src, (
        "OD-1 VIOLATION (RED): /api/public/orders/track leaks order "
        "existence, UUID, status and created_at on a bare phone with no "
        "proof — the minimal-field shape does not cure the missing proof."
    )


def test_s08_rate_limiter_fails_closed_for_authorization():
    """OD-1: authorization must never depend on a rate limiter that fails
    OPEN on limiter outage. Today rate-limit.ts returns
    {rateLimited: false} in its catch — RED (fail closed, or remove the
    authorization dependency)."""
    src = _read(RATE_LIMIT)
    catch_m = re.search(r"catch\s*(?:\([^)]*\))?\s*\{(.*?)\n\s*\}", src, re.S)
    assert catch_m, "R464: cannot locate the rate-limit catch block"
    assert "rateLimited: false" not in catch_m.group(1), (
        "OD-1 VIOLATION (RED): the rate limiter fails OPEN on limiter "
        "outage (returns rateLimited:false); any authorization decision "
        "downstream of it degrades to unthrottled phone enumeration."
    )


def test_s09_receipt_token_domain_separation():
    """OD-1/Antigravity condition 1: tracking/receipt proof must use a
    dedicated signing secret isolated from ADMIN_SESSION_SECRET, explicit
    purpose tags (track:/receipt:) and bounded expiry. Today: bare
    HMAC(ADMIN_SESSION_SECRET, orderId) truncated to 16 hex, no purpose
    tag, no expiry — RED."""
    src = _read(RECEIPT_TOKEN)
    assert "ADMIN_SESSION_SECRET" not in src, (
        "OD-1 VIOLATION (RED): receipt/track tokens derive directly from "
        "ADMIN_SESSION_SECRET — no domain separation; admin-secret rotation "
        "breaks live customer links and the two purposes can cross-unlock."
    )
    assert "track:" in src and "receipt:" in src, (
        "OD-1 VIOLATION (RED): no purpose tags (track:/receipt:) — a "
        "tracking link can unlock a full receipt."
    )
    assert re.search(r"expir|ttl|expire", src, re.I) is not None, (
        "OD-1 VIOLATION (RED): proof tokens carry no bounded expiry."
    )


# ─────────────────────────────────────────────────────────────────────────
# Confused-deputy pins (Codex Cut 1 owns the route fix; this is the oracle)
# ─────────────────────────────────────────────────────────────────────────

def test_s10_orders_status_server_resolved_identity():
    """Codex Cut 1 contract (pinned here, disjoint file ownership): status
    must bind to the verified session identity (auth uid ->
    customers.user_id), never a caller-supplied phone. Today: body phone +
    service-role lookup — RED until Cut 1 lands."""
    src = _read(ORDERS_STATUS)
    assert ".eq('phone_number'" not in src and '.eq("phone_number"' not in src, (
        "R464/Cut-1 CONTRACT (RED): /api/orders/status still resolves the "
        "customer from a caller-supplied phone via the service-role client "
        "(confused-deputy IDOR); authority must be the server-resolved "
        "session identity."
    )


def test_s11_receipt_page_owner_gate_id_space():
    """Receipt owner gate must compare like-for-like id spaces and fail
    CLOSED on NULL customer_id. Today: order.customer_id (customers.id)
    compared to user.id (Auth UID) and skipped when customer_id IS NULL —
    RED."""
    src = _read(RECEIPT_PAGE)
    assert "order.customer_id !== user.id" not in src, (
        "R464 (RED): receipt page compares customers.id to auth.users.id "
        "(id-space mismatch) and the guard is skipped when customer_id is "
        "NULL — fail-open owner gate."
    )


# ─────────────────────────────────────────────────────────────────────────
# F5 identity immutability (split own-row vs victim-row; trigger vs ACL)
# ─────────────────────────────────────────────────────────────────────────

def test_s12_farmers_user_id_mutation_guarded():
    """r298 layered control: farmers.user_id must be guarded by a column
    restriction and/or immutability trigger. Nothing in the chain guards it
    (only trg_farmers_updated_at, unrelated) — RED. Own-row user_id rebind
    is live today via the id-space 'Farmer updates own record' policy
    (USING auth.uid() = id, no WITH CHECK)."""
    guarded = False
    for name, sql in _all_migrations().items():
        code = _strip_comments(sql)
        if re.search(r"REVOKE\s+UPDATE\s*\(\s*user_id\s*\)", code, re.I):
            guarded = True
        if re.search(
            r"CREATE\s+TRIGGER\s+\w+[^;]*?ON\s+(?:public\.)?farmers[^;]*?"
            r"(user_id|ownership)",
            code,
            re.I | re.S,
        ):
            guarded = True
    assert guarded, (
        "F5/RED: no column restriction or trigger anywhere in the chain "
        "guards farmers.user_id — own-row rebind (farmers.id = auth.uid() "
        "shape) is reachable through the id-space UPDATE policy."
    )


def test_s13_farmers_update_policies_carry_with_check():
    """F5 (D5 state-emulated): every EFFECTIVE farmers UPDATE policy in
    the ordered forward-only chain must carry an explicit WITH CHECK so a
    matched row cannot be re-pointed (user_id rebinding). 'Farmer updates
    own record' (20260807100000) is never superseded and has none — RED.
    A compliant forward-only fix (new migration: DROP POLICY + CREATE
    POLICY ... WITH CHECK) flips this green without editing history."""
    offenders = []
    for pname, body in _effective_policies(r"(?:public\.)?farmers\b").items():
        if re.search(r"\bFOR\s+UPDATE\b", body, re.I) and not re.search(
            r"\bWITH\s+CHECK\b", body, re.I
        ):
            offenders.append(pname)
    assert not offenders, (
        "F5/RED: effective farmers UPDATE policies without WITH CHECK "
        f"(rebind reachable): {offenders}"
    )


def test_s14_profiles_role_column_restriction():
    """r298 layering: the trigger alone is a single point of failure;
    profiles.role must ALSO be column-restricted (REVOKE UPDATE(role) /
    explicit column GRANTs). Absent today — RED (layering leg; the trigger
    leg is pinned green in test_s15)."""
    restricted = False
    for name, sql in _all_migrations().items():
        code = _strip_comments(sql)
        if re.search(r"REVOKE\s+UPDATE\s*\(\s*role\s*\)", code, re.I):
            restricted = True
        if re.search(r"GRANT\s+UPDATE\s*\((?![^)]*\brole\b)[^)]*\)\s+ON\s+(?:public\.)?profiles", code, re.I):
            restricted = True
    assert restricted, (
        "F5/RED: profiles.role has no column-level restriction — role "
        "immutability rests entirely on the UPDATE OF role trigger "
        "(single layer; r298 requires ACL + trigger)."
    )


def test_s15_profiles_role_trigger_present():
    """Defense-in-depth that DOES hold today: preserve_profile_role() +
    ensure_profile_role_unchanged raise on non-admin role changes —
    must-not-break pin (GREEN)."""
    trg = _migration(MIG_CONS_TRG)
    assert "ensure_profile_role_unchanged" in trg and "BEFORE UPDATE OF role" in trg, (
        "F5 REGRESSION: the profiles role-guard trigger was removed."
    )
    assert "Only admins can modify user roles" in trg, (
        "F5 REGRESSION: preserve_profile_role() no longer raises on "
        "non-admin role modification."
    )


def test_s16_farmers_victim_takeover_denied():
    """OA-X1b (source leg, D5 state-emulated): every EFFECTIVE farmers
    UPDATE policy across the ordered chain requires an identity match
    (auth.uid() = id or auth.uid() = user_id), so an unrelated attacker
    cannot take over a victim row — GREEN pin. The rolled-back
    permissive-policy sensitivity proof lives in the negative controls
    module."""
    updates = {
        n: b
        for n, b in _effective_policies(r"(?:public\.)?farmers\b").items()
        if re.search(r"\bFOR\s+UPDATE\b", b, re.I)
    }
    assert updates, "R464: no effective farmers UPDATE policy found (census drift)"
    for name, body in updates.items():
        assert re.search(r"auth\.uid\(\)\s*=\s*(id|user_id)", body), (
            f"F5 REGRESSION: effective farmers UPDATE policy '{name}' does "
            f"not require an identity match: {body}"
        )


# ─────────────────────────────────────────────────────────────────────────
# Storage / scan_reviews / harvest_logs
# ─────────────────────────────────────────────────────────────────────────

def test_s17_storage_public_uploads_least_privilege():
    """Storage (D5 state-emulated): no EFFECTIVE storage.objects policy
    may admit any role to a whole bucket. 'Users access own uploads'
    (20260814000005) is created FOR ALL on bucket_id = 'public-uploads'
    OR folder match and is never superseded — RED. A forward-only DROP +
    least-privilege re-CREATE (or retirement) flips this green."""
    body = _effective_policies(r"storage\.objects\b").get(
        "Users access own uploads"
    )
    assert body is None or not re.search(r"\bFOR\s+ALL\b", body, re.I), (
        "RED: the effective storage.objects 'Users access own uploads' "
        "policy is FOR ALL on the whole public-uploads bucket (bucket_id "
        "match OR folder match) — dormant blast radius, must become "
        "least-privilege."
    )


def test_s18_scan_reviews_policy_id_space():
    """scan_reviews (D5 state-emulated): the EFFECTIVE farmer-read policy
    must not compare an farmers.id-space column to auth.uid(). 'Farmers
    can read their own scan reviews' (20260818100003) compares
    arbiter_decisions.farmer_id (an farmers.id-space FK) to auth.uid()
    and is never superseded — rightful legacy farmers are locked out —
    RED. A forward-only replacement flips this green."""
    body = _effective_policies(r"(?:public\.)?scan_reviews\b").get(
        "Farmers can read their own scan reviews"
    )
    assert body is None or "farmer_id = auth.uid()" not in body, (
        "RED: the effective scan_reviews farmer policy compares "
        "arbiter_decisions.farmer_id (farmers.id space) to auth.uid() "
        "(Auth space) — id-space bug locks out rightful owners."
    )


def test_s19_harvest_logs_fail_closed_on_null():
    """harvest_logs: rows with NULL farmer_id are invisible to everyone
    (fail-closed) and the owner mapping is correct — GREEN pin (behavior
    contract; a future permissive change must go red here)."""
    add = _migration(MIG_ADD_RLS)
    m = re.search(
        r"CREATE\s+POLICY\s+owner_manages_harvest_logs(.*?);", add, re.I | re.S
    )
    assert m, "R464: harvest_logs policy not found (census drift)"
    body = m.group(1)
    assert "farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid())" in body, (
        "REGRESSION: harvest_logs owner mapping no longer binds "
        "farmers.user_id to auth.uid()."
    )


# ─────────────────────────────────────────────────────────────────────────
# F2 header contract (corrected OA-C5: farmer_id NULL is the contract)
# ─────────────────────────────────────────────────────────────────────────

def test_s20_orders_header_farmer_attribution_contract():
    """F2 correction: multi-farmer carts have NO single-seller header
    attribution — no migration may write orders.farmer_id (future seller
    ownership belongs to order_items under Phase 2, which is NOT this PR).
    GREEN pin of the current contract across the WHOLE chain."""
    writers = []
    for name, sql in _all_migrations().items():
        code = _strip_comments(sql)
        for m in re.finditer(
            r"INSERT\s+INTO\s+public\.orders\s*\(([^)]*)\)", code
        ):
            if "farmer_id" in m.group(1):
                writers.append(name)
        if re.search(r"UPDATE\s+public\.orders\s+SET\s+[^;]*\bfarmer_id\b", code, re.I):
            writers.append(name)
    assert not writers, (
        "F2 CONTRACT DRIFT: migrations write orders.farmer_id (single-seller "
        f"header attribution): {sorted(set(writers))} — the multi-farmer "
        "header contract forbids it."
    )


def test_s21_no_farmer_admitting_orders_select_policy():
    """OD-2/F1 tripwire: no orders SELECT policy may admit farmers/family
    via order_items EXISTS (the PostgREST PII bypass Antigravity banned —
    including after any future Option B). None exists today — GREEN pin.
    The legacy 'Farmer reads orders' policy is inert (farmer_id never
    written) and must never be re-activated into a row-admitting shape."""
    for name, sql in _all_migrations().items():
        code = _strip_comments(sql)
        for m in re.finditer(
            r'CREATE\s+POLICY\s+"([^"]+)"\s+ON\s+(?:public\.)?orders\b(.*?);',
            code,
            re.I | re.S,
        ):
            body = " ".join(m.group(2).split())
            if re.search(r"\bFOR\s+SELECT\b", body, re.I) or (
                not re.search(r"\bFOR\s+(INSERT|UPDATE|DELETE|ALL)\b", body, re.I)
            ):
                assert "order_items" not in body.lower(), (
                    f"OD-2 TRIPWIRE: orders SELECT policy '{m.group(1)}' "
                    f"({name}) admits rows via order_items — the banned "
                    "PostgREST buyer-PII/cross-seller shape."
                )


# ─────────────────────────────────────────────────────────────────────────
# Positive pins (must-not-break set)
# ─────────────────────────────────────────────────────────────────────────

def test_s22_buyer_policy_maps_customer_user_id():
    """Buyer RLS: customer_id -> customers.user_id -> auth.uid(). GREEN."""
    truth = _migration(MIG_TRUTH)
    assert (
        "customer_id IN (" in truth
        and "WHERE c.user_id = auth.uid()" in truth
    ), "REGRESSION: buyer orders policy no longer maps through customers.user_id."


def test_s23_anon_catalog_active_products():
    """Anon storefront catalog: explicit policy, active products only. GREEN."""
    add = _migration(MIG_ADD_RLS)
    assert "public_read_active_products" in add and "TO anon, authenticated" in add, (
        "REGRESSION: anon catalog read policy changed shape."
    )


def test_s24_payouts_policy_maps_user_id():
    """Payouts farmer read: farmers.id WHERE user_id = auth.uid(). GREEN."""
    payouts = _migration(MIG_PAYOUTS)
    assert "farmer_id IN (" in payouts and "WHERE user_id = auth.uid()" in payouts, (
        "REGRESSION: payouts policy no longer maps through farmers.user_id."
    )


def test_s25_settlement_per_farmer_grouping():
    """Settlement system of record: per-farmer aggregation over
    order_items x products (GROUP BY p.farmer_id). GREEN."""
    rel = _migration(MIG_RELEASE)
    assert "GROUP BY p.farmer_id" in rel, (
        "REGRESSION: settlement no longer aggregates per farmer from item lineage."
    )


def test_s26_guest_checkout_rpc_service_role_only():
    """Guest COD rail: process_guest_checkout executable by service_role
    only (revoked from PUBLIC/anon/authenticated). GREEN."""
    frac = _migration(MIG_FRACTIONAL)
    assert (
        re.search(
            r"REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.process_guest_checkout"
            r"\s+FROM\s+PUBLIC,\s*anon,\s*authenticated",
            frac,
            re.I,
        )
        is not None
    ), "REGRESSION: process_guest_checkout is not service-role-only."


# ─────────────────────────────────────────────────────────────────────────
# Manifest self-consistency (no custom marker needed — see module docstring)
# ─────────────────────────────────────────────────────────────────────────

def test_manifest_matches_declared_tests():
    """Every name in EXPECTED_RED_ON_MAIN / EXPECTED_GREEN_ON_MAIN must be
    a real test in this module, the two sets must be disjoint, and together
    they must cover every test_s* test (so a new test cannot ship without a
    declared prediction)."""
    declared = EXPECTED_RED_ON_MAIN | EXPECTED_GREEN_ON_MAIN
    assert not (EXPECTED_RED_ON_MAIN & EXPECTED_GREEN_ON_MAIN), (
        "R464 manifest: a test is declared both RED and GREEN."
    )
    real = {
        n
        for n in globals()
        if n.startswith("test_s") and callable(globals()[n])
    }
    assert declared == real, (
        f"R464 manifest drift: undeclared={sorted(real - declared)} "
        f"stale={sorted(declared - real)}"
    )
