"""
test_r464_oracle_http.py — R464 Z/GLM test-only oracle, HTTP AXIS (disposable gateway only)

Work order: R464 owner-authorized test-only draft PR (#144/7094988262,
master owner decision #103/7094972882). Read test_r464_oracle_source.py's
docstring for the F1-F6 correction record.

FAIL-CLOSED ENVIRONMENT CONTRACT:
  * Requires JAYEON_API_BASE_URL pointing at a DISPOSABLE gateway instance
    seeded with the fixture manifest below (conftest api_client skips
    honestly without it — that skip IS the NOT-RUN record).
  * Requires fixture credentials in env (see FIXTURE_MANIFEST). Missing
    credentials skip the dependent test with an explicit NOT-RUN reason;
    they are never fabricated.

FIXTURE_MANIFEST (the disposable gateway must be seeded with):
  - customer A:  auth user + linked customers row, >=1 order, OTP phone 9800000001
  - customer B:  auth user + linked customers row, >=1 order, OTP phone 9800000002
  - farmer F1:   auth user (role farmer), farmers row via onboard shape
                 (farmers.id = auth uid), >=1 product, >=1 mixed order with F2
  - farmer F2:   auth user (role farmer), distinct farmers row, co-seller in
                 the same mixed order as F1
  - guest order: COD order created via the guest rail (no auth), phone
                 9800000003, and its ORDER ID exported as
                 JAYEON_TEST_GUEST_ORDER_ID — the positive fixture proving
                 the order EXISTS before any denial probe runs (D4: an
                 unseeded DB must never be able to false-pass a guest
                 denial test with 200 {"orders": []}).
  - admin:       auth user with profiles.role = 'admin'
  Env: JAYEON_TEST_CUSTOMER_A/B_TOKEN, JAYEON_TEST_FARMER_F1/F2_TOKEN,
       JAYEON_TEST_ADMIN_TOKEN, JAYEON_TEST_GUEST_PHONE,
       JAYEON_TEST_GUEST_ORDER_ID.

EXECUTED-STATE HONESTY: on the delivery branch this module was NOT-RUN
(no disposable gateway in the delivery sandbox). Expected verdicts are
PREDICTED until the first seeded run.

R465-A revision (D4, #189/7098101870): h1 now compares the RETURNED
order IDs against the caller's own history (a fixed Cut 1 #187 that
ignores the body phone and returns the caller's own orders must PASS);
f4a exclusions are ANDed and cover phone/address/whole-cart total;
h3's co-seller invariance is non-vacuous (non-null
sellerSubtotalPaise/totalAmount per order, matched id sets); guest tests
require the JAYEON_TEST_GUEST_ORDER_ID positive fixture before their
denial probes.
"""
from __future__ import annotations

import os

import pytest

FIXTURE_ENV = {
    "customer_a": "JAYEON_TEST_CUSTOMER_A_TOKEN",
    "customer_b": "JAYEON_TEST_CUSTOMER_B_TOKEN",
    "farmer_f1": "JAYEON_TEST_FARMER_F1_TOKEN",
    "farmer_f2": "JAYEON_TEST_FARMER_F2_TOKEN",
    "admin": "JAYEON_TEST_ADMIN_TOKEN",
}


def _cred(kind: str) -> str:
    env = FIXTURE_ENV[kind]
    token = os.environ.get(env)
    if not token:
        pytest.skip(
            f"NOT-RUN(no-fixture-credentials): {env} not set — the "
            "disposable gateway fixture manifest is incomplete."
        )
    return token


def _guest_order_id() -> str:
    """D4 positive fixture: the guest order for phone 9800000003 must be
    PROVEN to exist (its id exported by the seeding harness) before any
    denial probe can mean anything — an unseeded DB returning
    200 {\"orders\": []} can never false-pass a guest test again."""
    oid = os.environ.get("JAYEON_TEST_GUEST_ORDER_ID")
    if not oid:
        pytest.skip(
            "NOT-RUN(no-guest-order-fixture): JAYEON_TEST_GUEST_ORDER_ID "
            "not set — the guest positive fixture (a seeded guest-rail COD "
            "order for phone 9800000003) must exist before denial probes."
        )
    return oid


def _order_ids(body: dict) -> set:
    """Extract order ids from either response shape ({order, orders})."""
    ids = set()
    single = body.get("order")
    if isinstance(single, dict) and single.get("id"):
        ids.add(str(single["id"]))
    for o in body.get("orders") or []:
        if isinstance(o, dict) and o.get("id"):
            ids.add(str(o["id"]))
    return ids


# ─────────────────────────────────────────────────────────────────────────
# Anonymous surface
# ─────────────────────────────────────────────────────────────────────────

def test_oa_a4_anon_catalog_renders(api_client):
    """Positive: cookieless client sees the storefront catalog."""
    r = api_client.get("/store")
    assert r.status_code == 200, "anon storefront catalog broken"


# ─────────────────────────────────────────────────────────────────────────
# OD-1 guest tracking (F4 corrected: phone-only is NOT green)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_g2a_timeline_requires_order_scoped_proof(api_client):
    """OD-1 (D4): a timeline request MUST carry valid order-scoped signed
    proof; the proof gate must exist BEFORE any order lookup. The guest
    order is PROVEN to exist (JAYEON_TEST_GUEST_ORDER_ID), so an empty
    200 can only mean proper gating, never an unseeded fixture. RED
    today — the route accepts a bare phone."""
    guest_oid = _guest_order_id()
    r = api_client.get(
        "/api/public/orders/track?phone=9800000003"
    )
    proof_gated = r.status_code in (401, 403, 404)
    if r.status_code == 200:
        orders = r.json().get("orders") or []
        proof_gated = not orders and guest_oid not in {
            str(o.get("id")) for o in orders if isinstance(o, dict)
        }
    assert proof_gated, (
        f"OD-1 VIOLATION (RED expected today): phone-only timeline "
        f"request returned data for a phone whose guest order is "
        f"proven to exist (status={r.status_code}) without any "
        "order-scoped signed proof"
    )


def test_oa_g2b_unverified_phone_request_returns_nothing(api_client):
    """OD-1 (D4): a phone the caller has NOT proven ownership of must
    yield no order existence, UUID, status or timestamps — checked
    against the positive fixture (the guest order exists). RED today."""
    guest_oid = _guest_order_id()
    r = api_client.get(
        "/api/orders/track/public?phone=9800000003"
    )
    body = r.json() if r.status_code == 200 else {}
    orders = body.get("orders") or []
    leaked_ids = {str(o.get("id")) for o in orders if isinstance(o, dict)}
    assert not orders and guest_oid not in leaked_ids, (
        "OD-1 VIOLATION (RED expected today): unverified phone request "
        "leaked order data although the guest order is proven to exist "
        "(JAYEON_TEST_GUEST_ORDER_ID fixture)"
    )


def test_oa_g3_rich_tracker_fields_retired(api_client):
    """OD-1 (D4): payment_status / total_amount / items must never be
    exposed on an unauthenticated phone lookup, and the proven-existing
    guest order's data must not appear at all. RED today."""
    guest_oid = _guest_order_id()
    r = api_client.get(
        "/api/orders/track/public?phone=9800000003"
    )
    body = r.json() if r.status_code == 200 else {}
    orders = body.get("orders") or []
    leaked = any(
        k in o for o in orders if isinstance(o, dict)
        for k in ("paymentStatus", "totalAmount", "items")
    )
    guest_leaked = guest_oid in {
        str(o.get("id")) for o in orders if isinstance(o, dict)
    }
    assert not leaked and not guest_leaked, (
        "OD-1 VIOLATION (RED expected today): unauthenticated tracker "
        "exposes payment status, totals and/or items, or the "
        "proven-existing guest order's data"
    )


# ─────────────────────────────────────────────────────────────────────────
# Confused-deputy battery (Codex Cut 1 owns the fix; this is the oracle)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_h1_status_cross_phone_idor(api_client):
    """OD-1/confused deputy (D4): customer A's session + customer B's
    phone in the body must NOT return B's orders. The verdict compares
    the RETURNED order IDs against A's own-history IDs — a fixed Cut 1
    (#187) that ignores the body phone and returns A's own orders PASSES;
    any returned order that is not A's own is the IDOR signature. RED on
    main today (the route resolves the customer from the body phone via
    the service-role client)."""
    token = _cred("customer_a")
    r = api_client.post(
        "/api/orders/status",
        json={"phone": "9800000002"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r.status_code in (200, 400, 403, 404), f"unexpected status {r.status_code}"
    if r.status_code != 200:
        return  # a denial shape is an acceptable proof
    returned_ids = _order_ids(r.json())
    if not returned_ids:
        return  # no data returned — nothing leaked
    own = api_client.post(
        "/api/orders/status",
        json={"phone": "9800000001"},
        headers={"Authorization": f"Bearer {token}"},
    )
    own_ids = _order_ids(own.json() if own.status_code == 200 else {})
    leaked = returned_ids - own_ids
    assert not leaked, (
        "OA-H1 (RED expected today): /api/orders/status returned order "
        f"IDs {sorted(leaked)} that are not the caller's own under "
        "another customer's session with B's phone in the body "
        "(confused-deputy IDOR)"
    )


def test_oa_h1_positive_own_history(api_client):
    """Positive control for OA-H1: customer A asking for A's own phone
    still sees own history (Codex Cut 1 must preserve this)."""
    token = _cred("customer_a")
    r = api_client.post(
        "/api/orders/status",
        json={"phone": "9800000001"},
        headers={"Authorization": f"Bearer {token}"},
    )
    body = r.json() if r.status_code == 200 else {}
    assert r.status_code == 200 and (
        body.get("order") or body.get("orders")
    ), "buyer own-history positive control failed (legit path broken)"


def test_oa_h2a_receipt_mismatched_session_denied(api_client):
    """Receipt page: signed-in customer whose Auth UID is NOT the order's
    buyer must get 404. RED today where customer_id is set but compared
    across id spaces; fails open when NULL (OA-H2b)."""
    token = _cred("customer_b")  # B did not buy A's order
    r = api_client.get(
        "/store/receipt/00000000-0000-0000-0000-000000000001",
        headers={"Authorization": f"Bearer {token}"},
        follow_redirects=False,
    )
    assert r.status_code == 404, (
        f"OA-H2 (RED expected today): non-owner session did not get 404 "
        f"(status={r.status_code})"
    )


def test_oa_h2c_receipt_valid_token_allowed(api_client):
    """Positive: a valid signed receipt token renders the receipt."""
    pytest.skip(
        "NOT-RUN(needs-token-mint): minting a valid fixture receipt token "
        "requires the disposable gateway's ADMIN_SESSION_SECRET; the "
        "proof-key contract is OD-1-pending (dedicated secret + purpose "
        "tags). Executes once the proof model lands."
    )


# ─────────────────────────────────────────────────────────────────────────
# OD-2 seller surface (F3 corrected invariance)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_f4a_seller_response_masks_buyer(api_client):
    """OD-2 allowlist (D4): the seller response must mask the buyer name
    (customerDisplay with *** shape) AND contain NONE of buyer phone,
    buyer address, or the whole-cart total — every exclusion is required
    (AND, never OR). RED on main today (whole-cart totalAmount present);
    GREEN under Cut 4 (#188)."""
    token = _cred("farmer_f1")
    r = api_client.get(
        "/api/farmer/orders", headers={"Authorization": f"Bearer {token}"}
    )
    assert r.status_code == 200, f"seller orders route failed: {r.status_code}"
    orders = r.json().get("orders") or []
    assert orders, "fixture: farmer F1 has no orders"
    for o in orders:
        s = str(o).lower()
        for key in ("phone", "customer_phone", "customerphone",
                    "address", "customer_address", "customeraddress",
                    "totalamount"):
            assert key not in s, (
                f"OD-2 VIOLATION: seller response leaks '{key}'"
            )
        assert "*" in o.get("customerDisplay", ""), "buyer name not masked"


def test_oa_f4b_seller_response_omits_whole_cart_total(api_client):
    """OD-2: whole-cart totalAmount must be absent from seller responses.
    RED today."""
    token = _cred("farmer_f1")
    r = api_client.get(
        "/api/farmer/orders", headers={"Authorization": f"Bearer {token}"}
    )
    orders = r.json().get("orders") or []
    assert not any("totalAmount" in o for o in orders), (
        "OD-2 VIOLATION (RED expected today): seller response contains "
        "whole-cart totalAmount"
    )


def test_oa_h3_cross_seller_mutation_invariance(api_client):
    """F3 corrected (D4, non-vacuous): mutating the CO-SELLER's line must
    NOT change farmer F1's seller-visible amount. The comparison asserts
    a NON-NULL seller-visible amount for every compared order under
    whichever key the tree ships (sellerSubtotalPaise on #188+,
    totalAmount on main) and identical id sets — a [None] == [None]
    vacuous pass is impossible. RED today — the amount IS the whole-cart
    total, so it moves with the co-seller's line.

    Mutation step requires the service actor (admin token) to adjust F2's
    line quantity on the shared mixed order, then re-read F1's response.
    """
    admin = _cred("admin")
    f1 = _cred("farmer_f1")

    def _amounts(resp):
        out = []
        for o in resp.get("orders") or []:
            key = (
                "sellerSubtotalPaise"
                if "sellerSubtotalPaise" in o
                else "totalAmount"
            )
            out.append((o.get("id"), key, o.get(key)))
        return out

    before = api_client.get(
        "/api/farmer/orders", headers={"Authorization": f"Bearer {f1}"}
    ).json()
    before_amounts = _amounts(before)
    assert before_amounts, "fixture: farmer F1 has no seller orders"
    for oid, key, v in before_amounts:
        assert v is not None, (
            f"OA-H3 fixture/contract: seller order {oid} carries no "
            f"non-null amount under '{key}' — the invariance comparison "
            "would be vacuous"
        )
    # Mutation: the admin fixture endpoint is environment-provided; without
    # it this control cannot run (explicit NOT-RUN, never silently green).
    mut = os.environ.get("JAYEON_TEST_MUTATE_COSELLER_URL")
    if not mut:
        pytest.skip(
            "NOT-RUN(no-mutation-endpoint): co-seller mutation requires the "
            "disposable environment's fixture mutation endpoint "
            "(JAYEON_TEST_MUTATE_COSELLER_URL)."
        )
    r = api_client.post(mut, headers={"Authorization": f"Bearer {admin}"})
    assert r.status_code == 200, f"mutation endpoint failed: {r.status_code}"
    after = api_client.get(
        "/api/farmer/orders", headers={"Authorization": f"Bearer {f1}"}
    ).json()
    after_amounts = _amounts(after)
    assert {a[0] for a in before_amounts} == {a[0] for a in after_amounts}, (
        "OA-H3: the seller order id set changed across the mutation — "
        "fixture instability"
    )
    assert before_amounts == after_amounts, (
        "OA-H3 (RED expected today): seller-visible amount changed when a "
        "co-seller's line was mutated — whole-cart total breaks the "
        "cross-seller invariance OD-2 requires"
    )
