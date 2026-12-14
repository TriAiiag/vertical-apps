"""
test_family_member_rls.py  (r242 — migration-chain repair review, P1)

The forged-membership denial suite the review required. Attack sequence
under test (raised against the r241 policy shape, verified byte-level):

  1. An attacker authenticates with their OWN phone number P.
  2. They try to INSERT a family_members row with their own user_id,
     their own phone_number P, and a VICTIM farmer's farmer_id.
  3. Under the r241 policies ("family_own" FOR ALL user_id = auth.uid())
     that insert SUCCEEDED, and the orders policy then trusted the row's
     phone match — a self-service cross-tenant read of the victim's orders.

The r242 repair replaces self-service membership with an invitation model:
only the farmer OWNER (farmers.user_id = auth.uid()) can write membership
rows; invited members can read their own row and nothing else. These tests
prove the forgery path is dead and the legitimate paths still work —
against the LIVE policy set, not the SQL text.

Impersonation uses the harness scaffolding (auth.uid()/auth.jwt() read
request.jwt.claims), so every assertion exercises the real RLS engine:
SET LOCAL ROLE authenticated + set_config('request.jwt.claims', ...).
"""
from __future__ import annotations

import uuid

import pytest

# --------------------------------------------------------------------- #
# Fixtures / helpers
# --------------------------------------------------------------------- #

RLS_MIGRATION_RELS = (
    "supabase/migrations/20260814000005_rebac_and_storage_rls.sql",
    "supabase/migrations/20260818100003_consolidated_rls_policies.sql",
)


def _read(repo_root, rel: str) -> str:
    p = repo_root / rel
    assert p.is_file(), f"Source not found: {p}"
    return p.read_text(encoding="utf-8")


@pytest.fixture()
def rls_db(real_postgres: str):
    """Yield a connection with the family/orders policies verified present.

    Grants mirror what Supabase provisions by default on the public schema
    (anon/authenticated table access) — on vanilla Postgres the CI container
    starts with none, and RLS denial tests are meaningless without them.
    """
    import psycopg2

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    cur = conn.cursor()
    cur.execute(
        "SELECT COUNT(*) FROM pg_policies WHERE schemaname = 'public' "
        "AND tablename = 'family_members' "
        "AND policyname = 'family_owner_manages_members'"
    )
    if cur.fetchone()[0] == 0:
        conn.close()
        pytest.skip(
            "family_owner_manages_members policy not present — the r242 "
            "migration-chain repair was not applied to this database"
        )
    cur.execute("GRANT SELECT, INSERT, UPDATE ON public.orders TO authenticated")
    cur.execute("GRANT SELECT, INSERT, UPDATE ON public.family_members TO authenticated")
    cur.execute("GRANT SELECT ON public.farmers TO authenticated")
    # The orders SELECT policies subquery into customers (customer-side
    # policy) — policy subqueries run with the CALLER's privileges, and
    # Supabase's default grants cover all of public. Mirror that.
    cur.execute("GRANT SELECT ON public.customers TO authenticated")
    # The on_auth_user_created trigger (handle_new_user) writes
    # profiles.full_name — the REPO chain's profiles shape. A prod-shaped
    # clone carries the off-book profiles (display_name) where that INSERT
    # dies (a real prod-signup drift, reported separately); these tests
    # exercise family RLS, not the signup trigger, so park it.
    cur.execute("ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created")
    conn.commit()
    try:
        yield conn
    finally:
        conn.rollback()
        cur = conn.cursor()
        cur.execute("REVOKE SELECT, INSERT, UPDATE ON public.orders FROM authenticated")
        cur.execute("REVOKE SELECT, INSERT, UPDATE ON public.family_members FROM authenticated")
        cur.execute("REVOKE SELECT ON public.farmers FROM authenticated")
        cur.execute("REVOKE SELECT ON public.customers FROM authenticated")
        cur.execute("ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created")
        conn.commit()
        conn.close()


def _as(cur, sub: str, phone: str | None = None):
    """Impersonate an authenticated user for the CURRENT transaction."""
    claims = '{"sub": "%s", "role": "authenticated"%s}' % (
        sub, ', "phone": "%s"' % phone if phone else "")
    cur.execute("SELECT set_config('request.jwt.claims', %s, true)", (claims,))
    cur.execute("SET LOCAL ROLE authenticated")


def _as_owner(cur):
    """Back to the migration-runner identity (table owner, RLS bypass)."""
    cur.execute("RESET ROLE")


def _phone_for(user_id: str) -> str:
    """Unique-per-run phone (the auth trigger enforces profiles.phone
    uniqueness, and constants collide across reruns of a dev DB)."""
    return "+91" + user_id.replace("-", "")[:12]


def _mk_user(cur, user_id: str, phone: str | None = None) -> str:
    """Create the auth.users row the farmers.user_id FK requires (the
    harness scaffolding provisions a real auth.users table)."""
    cur.execute(
        "INSERT INTO auth.users (id, email, phone) VALUES (%s, %s, %s) "
        "ON CONFLICT (id) DO NOTHING",
        (user_id, f"{user_id[:8]}@test.local", phone),
    )
    return user_id


def _mk_farmer(cur, user_id: str | None, name: str = "Farmer") -> str:
    fid = str(uuid.uuid4())
    if user_id is not None:
        _mk_user(cur, user_id)
    cur.execute(
        "INSERT INTO farmers (id, user_id, name, phone) VALUES (%s, %s, %s, %s)",
        (fid, user_id, f"{name} {fid[:8]}", f"rls-{fid[:8]}"),
    )
    return fid


def _insert_member(cur, *, user_id: str, name: str, phone: str,
                   farmer_id: str, active: bool) -> None:
    """Shape-adaptive membership insert: the clean chain's family_members
    (20260810000001) has no age column; the off-book prod shape requires it
    (NOT NULL). Detect once per call, insert accordingly."""
    cur.execute(
        "SELECT EXISTS (SELECT 1 FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'family_members' "
        "AND column_name = 'age')")
    has_age = cur.fetchone()[0]
    if has_age:
        cur.execute(
            "INSERT INTO family_members (user_id, name, age, phone_number, "
            "farmer_id, is_active) VALUES (%s, %s, 30, %s, %s, %s)",
            (user_id, name, phone, farmer_id, active),
        )
    else:
        cur.execute(
            "INSERT INTO family_members (user_id, name, phone_number, "
            "farmer_id, is_active) VALUES (%s, %s, %s, %s, %s)",
            (user_id, name, phone, farmer_id, active),
        )


def _mk_order(cur, farmer_id: str) -> str:
    oid = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO orders (id, farmer_id, customer_name, customer_phone, "
        "customer_address, status, total_amount, payment_method, "
        "payment_status) VALUES (%s, %s, 'RB', '9000000000', 'addr', "
        "'PENDING_HARVEST', 1000, 'COD', 'COD_PENDING')",
        (oid, farmer_id),
    )
    return oid


# --------------------------------------------------------------------- #
# The P1 attack: forged membership -> cross-tenant order read
# --------------------------------------------------------------------- #

def test_forged_membership_insert_denied(rls_db) -> None:
    """Attack step 2-4: the attacker's self-service INSERT must be rejected
    by RLS — membership rows are farmer-owner invitations, not self-service."""
    conn = rls_db
    cur = conn.cursor()
    owner_v, attacker = str(uuid.uuid4()), str(uuid.uuid4())
    attacker_phone = _phone_for(attacker)
    _mk_user(cur, attacker, phone=attacker_phone)
    victim_f = _mk_farmer(cur, owner_v, name="Victim")
    conn.commit()

    _as(cur, attacker, phone=attacker_phone)
    with pytest.raises(Exception) as excinfo:
        _insert_member(
            cur, user_id=attacker, name="Attacker",
            phone=attacker_phone, farmer_id=victim_f, active=True,
        )
    assert "row-level security" in str(excinfo.value).lower() or \
        "insufficient_privilege" in str(excinfo.value).lower(), (
            f"FORGERY SUCCEEDED: attacker INSERT was not blocked by RLS ({excinfo.value})"
        )
    conn.rollback()


def test_forged_membership_update_repoint_denied(rls_db) -> None:
    """Attack variant: the attacker cannot re-point an EXISTING own-row
    (e.g. an invitation they legitimately hold for farmer A) at victim
    farmer B, and cannot re-activate a deactivated row."""
    conn = rls_db
    cur = conn.cursor()
    owner_a, attacker = str(uuid.uuid4()), str(uuid.uuid4())
    attacker_phone = _phone_for(attacker)
    _mk_user(cur, attacker, phone=attacker_phone)
    farmer_a = _mk_farmer(cur, owner_a, name="A")
    farmer_b = _mk_farmer(cur, str(uuid.uuid4()), name="VictimB")
    # The legitimate invitation: farmer A's owner invited the attacker's phone.
    _insert_member(
        cur, user_id=attacker, name="Attacker",
        phone=attacker_phone, farmer_id=farmer_a, active=False,
    )
    conn.commit()

    _as(cur, attacker, phone=attacker_phone)
    # RLS UPDATE on rows the caller cannot see is a SILENT 0-row operation
    # (USING fails) — the proof is the rowcount AND the unchanged row.
    cur.execute(
        "UPDATE family_members SET farmer_id = %s, is_active = true "
        "WHERE user_id = %s",
        (farmer_b, attacker),
    )
    assert cur.rowcount == 0, (
        "RE-POINT SUCCEEDED: attacker UPDATE touched a row it cannot own."
    )
    cur.execute("RESET ROLE")
    cur.execute(
        "SELECT farmer_id, is_active FROM family_members WHERE user_id = %s",
        (attacker,),
    )
    row = cur.fetchone()
    assert row is not None and str(row[0]) == farmer_a and row[1] is False, (
        f"RE-POINT SUCCEEDED: row changed under the attacker ({row})"
    )
    conn.rollback()


def test_no_membership_no_visibility_even_with_noise(rls_db) -> None:
    """End-to-end negative: an attacker with NO owner-written membership sees
    NOTHING of the victim's orders — even when the victim's farmer has other
    ACTIVE family invitations on file (targeted noise, so the policy cannot
    pass by accident of an empty table), and the attacker's own farmer's
    orders are the only ones visible to them.

    r242 premise note: under the invitation model a phone-matching row that
    the farmer OWNER wrote is a legitimate grant by definition — so the
    forged-row scenario is unreachable by construction (the write is denied,
    proven above). What must still hold unconditionally is that NOTHING ELSE
    grants: no phone self-match without an owner-written row, no visibility
    through other members' invitations, no cross-farmer leakage.
    """
    conn = rls_db
    cur = conn.cursor()
    owner_v, attacker = str(uuid.uuid4()), str(uuid.uuid4())
    attacker_phone = _phone_for(attacker)
    _mk_user(cur, attacker, phone=attacker_phone)
    victim_f = _mk_farmer(cur, owner_v, name="Victim")
    victim_oid = _mk_order(cur, victim_f)
    # Targeted noise: the victim's owner DID invite someone (a different
    # member with a different phone) — active, phone-matching, legitimate.
    noise_member = str(uuid.uuid4())
    noise_phone = _phone_for(noise_member)
    _mk_user(cur, noise_member, phone=noise_phone)
    _as_owner(cur)
    _insert_member(
        cur, user_id=noise_member, name="Noise",
        phone=noise_phone, farmer_id=victim_f, active=True,
    )
    # The attacker owns their OWN farmer with an order (self-visibility is
    # the only thing they should get).
    attacker_f = _mk_farmer(cur, attacker, name="AttackerOwn")
    attacker_oid = _mk_order(cur, attacker_f)
    conn.commit()

    _as(cur, attacker, phone=attacker_phone)
    cur.execute("SELECT COUNT(*) FROM orders")
    assert cur.fetchone()[0] == 1, (
        "CROSS-TENANT READ or MISSING SELF-READ: the unrelated attacker must "
        "see exactly their own farmer's order (their farmer ownership), "
        "nothing of the victim's."
    )
    cur.execute("SELECT id FROM orders")
    visible = {str(r[0]) for r in cur.fetchall()}
    assert visible == {attacker_oid}, (
        f"CROSS-TENANT READ: attacker sees {visible} — expected only their "
        "own order {attacker_oid}."
    )
    conn.rollback()


def test_farmer_owner_reads_own_orders(rls_db) -> None:
    """The canonical identity mapping: farmers.user_id = auth.uid() (NOT
    auth.uid() = farmer_id, which mixes the two id spaces)."""
    conn = rls_db
    cur = conn.cursor()
    owner = str(uuid.uuid4())
    farmer_f = _mk_farmer(cur, owner, name="Owner")
    oid = _mk_order(cur, farmer_f)
    conn.commit()

    _as(cur, owner)
    cur.execute("SELECT COUNT(*) FROM orders")
    assert cur.fetchone()[0] == 1, (
        "LEGIT PATH BROKEN: the farmer owner cannot read their own orders — "
        "the farmers.user_id mapping is wrong."
    )
    conn.rollback()


def test_invited_family_member_reads_orders(rls_db) -> None:
    """Invitation by phone, written by the farmer OWNER: the invited member
    (JWT phone matches) can read the farmer's orders."""
    conn = rls_db
    cur = conn.cursor()
    owner, member = str(uuid.uuid4()), str(uuid.uuid4())
    member_phone = _phone_for(member)
    _mk_user(cur, member, phone=member_phone)
    farmer_f = _mk_farmer(cur, owner, name="Inviter")
    oid = _mk_order(cur, farmer_f)
    # The owner writes the invitation (this must be ALLOWED for the owner).
    _as(cur, owner)
    _insert_member(
        cur, user_id=member, name="Member",
        phone=member_phone, farmer_id=farmer_f, active=True,
    )
    conn.commit()

    _as(cur, member, phone=member_phone)
    cur.execute("SELECT COUNT(*) FROM orders")
    assert cur.fetchone()[0] == 1, (
        "LEGIT PATH BROKEN: an owner-invited, phone-matching family member "
        "cannot read the farmer's orders."
    )
    # The member can read their own family_members row...
    cur.execute("SELECT COUNT(*) FROM family_members WHERE user_id = %s", (member,))
    assert cur.fetchone()[0] == 1
    # ...but cannot deactivate or re-point it (silent 0-row UPDATE).
    cur.execute(
        "UPDATE family_members SET is_active = false WHERE user_id = %s",
        (member,),
    )
    assert cur.rowcount == 0, (
        "MEMBER SELF-SERVICE WRITE: the invited member modified their own "
        "membership row (deactivated it themselves)."
    )
    conn.rollback()


def test_deactivated_membership_reads_nothing(rls_db) -> None:
    """is_active = false revokes the family grant immediately."""
    conn = rls_db
    cur = conn.cursor()
    owner, member = str(uuid.uuid4()), str(uuid.uuid4())
    member_phone = _phone_for(member)
    _mk_user(cur, member, phone=member_phone)
    farmer_f = _mk_farmer(cur, owner, name="Revoker")
    _mk_order(cur, farmer_f)
    _as(cur, owner)
    _insert_member(
        cur, user_id=member, name="Member",
        phone=member_phone, farmer_id=farmer_f, active=False,
    )
    conn.commit()

    _as(cur, member, phone=member_phone)
    cur.execute("SELECT COUNT(*) FROM orders")
    assert cur.fetchone()[0] == 0, (
        "REVOCATION BROKEN: a deactivated (is_active=false) membership "
        "still grants order visibility."
    )
    conn.rollback()


# --------------------------------------------------------------------- #
# Static shape pins (falsifiable without a DB)
# --------------------------------------------------------------------- #

def test_invitation_model_pinned_in_source(repo_root) -> None:
    """The policy shape is pinned so a future edit cannot silently
    reintroduce the self-service membership."""
    rebac = _read(repo_root, RLS_MIGRATION_RELS[0])
    consolidated = _read(repo_root, RLS_MIGRATION_RELS[1])
    # No FOR ALL policy keyed on user_id = auth.uid() may remain.
    assert "CREATE POLICY \"family_own\"" not in consolidated, (
        "RLS REGRESSION: family_own (self-service membership) is back."
    )
    # The orders policy must map the farmer through farmers.user_id.
    assert "farmer_id IN (SELECT id FROM public.farmers WHERE user_id = auth.uid())" in rebac, (
        "RLS REGRESSION: orders policy no longer maps the farmer owner "
        "through farmers.user_id (identity-space mixing is back)."
    )
    # Membership writes are owner-gated.
    assert "family_owner_manages_members" in consolidated, (
        "RLS REGRESSION: the owner-managed membership policy is gone."
    )
