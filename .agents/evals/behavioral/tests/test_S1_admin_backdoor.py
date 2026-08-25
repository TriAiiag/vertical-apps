"""
test_S1_admin_backdoor.py

P0 IDs
-----
- S-1 : Hardcoded admin backdoor password ("jayeone2026").
- S-3 : Admin-session cookie format mismatch (issuer vs verifier).

Exploit
-------
S-1:
    POST /api/admin/auth  {"password": "jayeone2026"}
    If the fix is correct, the gateway MUST return 401.
    If the backdoor is still present, the gateway returns 200 with a session
    cookie and the attacker has full admin access.

S-3:
    Even after the backdoor is removed, the legitimate admin login flow
    can be broken because:
        admin/auth/route.ts   issues  cookie = `authenticated:<ts>`
        route-guards.ts       checks  role === 'admin'
    So `verifyAdminSession` returns False for EVERY cookie the auth route
    issues, and all 8 admin endpoints answer 401 to legitimate admins.

Expected behavior AFTER fix
---------------------------
- POST /api/admin/auth with "jayeone2026"       -> 401
- POST /api/admin/auth with the env-var password -> 200
- GET  /api/admin/expenses with the issued cookie -> NOT 401
- The cookie value (before signature) starts with `admin:`, not `authenticated:`.

Expected behavior BEFORE fix
---------------------------
- Either the backdoor returns 200 (S-1 unfixed)
- Or the legitimate login returns 200 but every /api/admin/* returns 401
  (S-3 cookie format mismatch).

Run
---
    pytest behavioral/tests/test_S1_admin_backdoor.py -v
"""
from __future__ import annotations

import re
from pathlib import Path

import pytest

BACKDOOR_PASSWORD = "jayeone2026"
SESSION_COOKIE_NAME = "jayeone_admin_session"


# --------------------------------------------------------------------- #
# 1. Static (no fixtures) — backdoor literal must be gone from source
# --------------------------------------------------------------------- #

def test_backdoor_literal_absent_from_auth_route(repo_root: Path) -> None:
    """S-1: The literal "jayeone2026" must not appear in admin/auth/route.ts
    as a string literal (i.e., as a hardcoded credential).

    This static check is a fast first-line defense; the behavioral test
    `test_backdoor_password_rejected` is the authoritative proof.
    """
    auth_route = (
        repo_root
        / "apps" / "os-gateway"
        / "src" / "app" / "api" / "admin" / "auth" / "route.ts"
    )
    assert auth_route.is_file(), f"Admin auth route not found: {auth_route}"

    source = auth_route.read_text(encoding="utf-8")

    # Strip line + block comments so a backdoor mentioned in a comment does
    # not false-positive. We only want to flag actual string literals.
    cleaned = re.sub(r"//.*$", "", source, flags=re.MULTILINE)
    cleaned = re.sub(r"/\*.*?\*/", "", cleaned, flags=re.DOTALL)

    # Match "jayeone2026" or 'jayeone2026' as a string literal.
    matches = re.findall(r'["\']jayeone2026["\']', cleaned)
    assert not matches, (
        f"S-1 BYPASS: The string literal 'jayeone2026' still appears in "
        f"{auth_route}. The hardcoded admin backdoor was not removed. "
        f"Matches: {matches}"
    )


def test_default_hash_literal_absent_from_auth_route(repo_root: Path) -> None:
    """S-1: No DEFAULT_HASH fallback should be present in the auth route.

    The earlier bug shipped a `DEFAULT_HASH` constant that authenticated
    even when ADMIN_PASSWORD_HASH was unset. Removing the literal is the
    minimum bar for the fix.
    """
    auth_route = (
        repo_root
        / "apps" / "os-gateway"
        / "src" / "app" / "api" / "admin" / "auth" / "route.ts"
    )
    source = auth_route.read_text(encoding="utf-8")
    cleaned = re.sub(r"//.*$", "", source, flags=re.MULTILINE)
    cleaned = re.sub(r"/\*.*?\*/", "", cleaned, flags=re.DOTALL)

    assert "DEFAULT_HASH" not in cleaned, (
        "S-1 BYPASS: A DEFAULT_HASH constant is still defined in "
        f"{auth_route}. This is the in-source fallback hash that lets an "
        "attacker authenticate even when ADMIN_PASSWORD_HASH is unset. "
        "Remove it and fail-closed when the env var is missing."
    )


def test_auth_route_fails_closed_when_env_var_missing(repo_root: Path) -> None:
    """S-1: When ADMIN_PASSWORD_HASH is unset/empty, the route must return
    500 (fail-closed), not silently fall back to a default hash.
    """
    auth_route = (
        repo_root
        / "apps" / "os-gateway"
        / "src" / "app" / "api" / "admin" / "auth" / "route.ts"
    )
    source = auth_route.read_text(encoding="utf-8")
    cleaned = re.sub(r"//.*$", "", source, flags=re.MULTILINE)
    cleaned = re.sub(r"/\*.*?\*/", "", cleaned, flags=re.DOTALL)

    # The fail-closed pattern: there must be a check that the env var is
    # set AND an early-return 500 when it isn't. Both must appear in the
    # function body.
    has_env_check = bool(
        re.search(
            r"process\.env\.ADMIN_PASSWORD_HASH",
            cleaned,
        )
    )
    has_500 = bool(re.search(r"status:\s*500", cleaned))

    # Additionally, the check must come BEFORE the bcrypt.compare call
    # (otherwise the route would crash instead of failing closed).
    env_pos = cleaned.find("process.env.ADMIN_PASSWORD_HASH")
    compare_pos = cleaned.find("bcrypt.compare")
    fail_closed_order_ok = (
        env_pos >= 0 and compare_pos >= 0 and env_pos < compare_pos
    )

    assert has_env_check, (
        "S-1 BYPASS: The auth route does not read ADMIN_PASSWORD_HASH from "
        "the environment."
    )
    assert has_500, (
        "S-1 BYPASS: The auth route does not return HTTP 500 when "
        "ADMIN_PASSWORD_HASH is unset/empty. Without this fail-closed path, "
        "the route can fall back to a default hash and authenticate attackers."
    )
    assert fail_closed_order_ok, (
        "S-1 BYPASS: The ADMIN_PASSWORD_HASH check must come BEFORE the "
        "bcrypt.compare call so the route fails closed when the env var is "
        "missing. Currently the check is missing or misplaced."
    )


# --------------------------------------------------------------------- #
# 2. Behavioral — backdoor must be rejected at runtime
# --------------------------------------------------------------------- #

def test_backdoor_password_rejected(api_client, admin_password_hash) -> None:
    """S-1 (behavioral): POST the backdoor password, expect 401.

    This is the authoritative exploit attempt. If the gateway accepts
    "jayeone2026" and returns 200, the backdoor is live.
    """
    response = api_client.post(
        "/api/admin/auth",
        json={"password": BACKDOOR_PASSWORD},
    )
    assert response.status_code == 401, (
        f"S-1 BYPASS: Admin backdoor still works! "
        f"POST /api/admin/auth with password='{BACKDOOR_PASSWORD}' returned "
        f"{response.status_code} (expected 401). "
        f"The hardcoded backdoor was not removed at runtime."
    )


def test_correct_password_authenticates(api_client, admin_password: str) -> None:
    """S-1 positive control: a correct login with the env-var bcrypt hash
    must succeed. This guards against an over-correct fix that rejects
    every password (including the legitimate one).
    """
    response = api_client.post(
        "/api/admin/auth",
        json={"password": admin_password},
    )
    assert response.status_code == 200, (
        f"S-1 REGRESSION: Legitimate admin login failed. "
        f"POST /api/admin/auth with the env-var password returned "
        f"{response.status_code} (expected 200). "
        f"Body: {response.text[:200]}"
    )


# --------------------------------------------------------------------- #
# 3. S-3 — cookie format mismatch
# --------------------------------------------------------------------- #

def test_session_cookie_uses_admin_prefix(api_client, admin_password: str) -> None:
    """S-3: The signed cookie value (before the signature) MUST start with
    `admin:` — that is what `verifyAdminSession` requires.

    The bug: the auth route issues `authenticated:<ts>` but the verifier
    checks `role === 'admin'`. The verifier therefore rejects every cookie
    the issuer produces.
    """
    login = api_client.post(
        "/api/admin/auth",
        json={"password": admin_password},
    )
    assert login.status_code == 200, (
        f"S-3 PRECONDITION FAILED: Login failed: {login.status_code} "
        f"{login.text[:200]}"
    )

    cookie = login.cookies.get(SESSION_COOKIE_NAME)
    assert cookie, (
        f"S-3 BYPASS: Login succeeded but no '{SESSION_COOKIE_NAME}' cookie "
        f"was issued. Cannot verify the cookie format."
    )

    # The signed cookie has the form `<value>.<hex_signature>`.
    # Inspect the value (everything before the final dot).
    value = cookie.rsplit(".", 1)[0]
    assert value.startswith("admin:"), (
        f"S-3 BYPASS: Cookie value '{value[:48]}...' starts with "
        f"'{value.split(':', 1)[0]}:' but the verifier in route-guards.ts "
        f"requires the prefix 'admin:'. Every admin endpoint will return "
        f"401 to legitimate admins. Fix admin/auth/route.ts:67 to issue "
        f"`admin:${Date.now()}` instead of `authenticated:${Date.now()}`."
    )


def test_admin_endpoint_accepts_issued_cookie(api_client, admin_password: str) -> None:
    """S-3 (end-to-end): After a successful login, GET /api/admin/expenses
    must NOT return 401.

    This is the canonical behavioral check that the cookie the issuer
    produces actually passes the verifier.
    """
    login = api_client.post(
        "/api/admin/auth",
        json={"password": admin_password},
    )
    assert login.status_code == 200, (
        f"S-3 PRECONDITION FAILED: Login failed: {login.status_code}"
    )

    cookies = login.cookies
    issued = cookies.get(SESSION_COOKIE_NAME)
    assert issued, (
        "S-3 BYPASS: Login succeeded but no session cookie was issued."
    )

    response = api_client.get("/api/admin/expenses", cookies=cookies)
    assert response.status_code != 401, (
        f"S-3 BYPASS: The cookie issued by /api/admin/auth is rejected by "
        f"/api/admin/expenses (got 401). The cookie prefix "
        f"'authenticated:' does not match the verifier that checks "
        f"role === 'admin'. All 8 admin endpoints answer 401 to legitimate "
        f"admins."
    )


def test_admin_endpoint_rejects_no_cookie(api_client) -> None:
    """S-3 negative control: GET /api/admin/expenses with NO cookie must
    still return 401. This guards against an over-fix that disables auth.
    """
    response = api_client.get("/api/admin/expenses")
    assert response.status_code == 401, (
        f"S-3 REGRESSION: GET /api/admin/expenses with NO cookie returned "
        f"{response.status_code} (expected 401). Admin auth was disabled "
        f"entirely, which is the opposite of the S-3 fix."
    )


def test_admin_endpoint_rejects_tampered_cookie(api_client, admin_password: str) -> None:
    """S-3 integrity: A cookie with a forged role prefix must be rejected.

    An attacker might try to bypass the cookie check by submitting a cookie
    like `admin:<ts>.<forged_sig>`. The verifier must reject it because the
    HMAC signature won't match.
    """
    login = api_client.post(
        "/api/admin/auth",
        json={"password": admin_password},
    )
    assert login.status_code == 200, (
        f"S-3 PRECONDITION FAILED: Login failed: {login.status_code}"
    )

    # Take the issued cookie and replace the value (before final dot) with
    # a forged 'admin:999999999999' value. The signature will not match.
    issued = login.cookies.get(SESSION_COOKIE_NAME)
    forged = f"admin:999999999999.{'0' * 64}"
    cookies = {SESSION_COOKIE_NAME: forged}

    response = api_client.get("/api/admin/expenses", cookies=cookies)
    assert response.status_code == 401, (
        f"S-3 BYPASS: Tampered cookie accepted! /api/admin/expenses returned "
        f"{response.status_code} (expected 401) for a cookie with a forged "
        f"role prefix and signature. The verifier is not validating the HMAC."
    )
