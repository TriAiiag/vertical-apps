"""
🔐 AUTH-SEAM CONTRACT TEST — the tripwire for N-3 (audit 2026-08-25)

WHY THIS TEST EXISTS
====================
The systemic bearer-vs-cookie mismatch (N-3) was missed for 6 audit rounds
because each side was tested in isolation:
  - Client-side tests (test_M4_bearer_token.py) verified a Bearer header is SENT
  - Server-side tests verified a guard EXISTS (requireFarmerSession etc.)
No test ever verified the JOINED contract: that a bearer-authenticated request
is ACCEPTED by a guarded route. The seam between client and server went
uninspected, and 19 native-facing routes 401'd silently in production.

This test statically verifies the server-side half of the seam: that
requireRole (the guard behind requireFarmerSession / requireCustomerSession
and the 19 native-facing routes) reads the Authorization header. If anyone
reverts the bearer fallback, this test fails loudly.

WHAT THIS CATCHES
================
- A revert of the requireRole bearer fallback (the N-3 fix).
- A refactor that moves Authorization handling out of requireRole without
  routing all native-facing guards through the new path.
- A silent rename that leaves bearer handling in a dead branch.

WHAT THIS DOES NOT CATCH (by design — paired with the client-side M-4 test)
==========================================================================
- That the client actually sends the header (covered by test_M4_bearer_token.py).
- That the JWT is valid (needs a live session — covered by integration tests).
- That RLS allows the profile self-lookup (needs a live DB — out of scope here).

FALSIFIABILITY
==============
On the pre-N-3 chain (commit ec9b75d as audited): requireRole only reads
the cookie session, no Authorization reference → both tests below FAIL.
After the N-3 fix is applied: both PASS. The transition is the proof.
"""

import re
from pathlib import Path

import pytest

# Resolve repo root: this file lives at <repo>/.agents/evals/behavioral/tests/
REPO_ROOT = Path(__file__).resolve().parents[4]
ROUTE_GUARDS = REPO_ROOT / "apps/os-gateway/src/lib/security/route-guards.ts"


def _read_require_role_body() -> str:
    """Extract the requireRole function body (up to the next top-level export)."""
    src = ROUTE_GUARDS.read_text(encoding="utf-8")
    m = re.search(
        r"export\s+async\s+function\s+requireRole\b.*?(?=\nexport\s+async\s+function\s+(?!requireRole\b)\w)",
        src,
        re.DOTALL,
    )
    assert m, "requireRole function not found in route-guards.ts"
    return m.group(0)


def _read_full_source() -> str:
    assert ROUTE_GUARDS.exists(), (
        f"N-3 INFRA: route-guards.ts not found at {ROUTE_GUARDS}. "
        "The repo layout may have changed."
    )
    return ROUTE_GUARDS.read_text(encoding="utf-8")


class TestAuthSeamRequireRoleBearerFallback:
    """The N-3 fix: requireRole must read the Authorization header and create
    a bearer-authenticated client when no cookie session exists."""

    def test_require_role_reads_authorization_header(self) -> None:
        """If requireRole never reads req.headers.Authorization, the bearer
        path is dead — every native-app call 401s even with a valid JWT."""
        body = _read_require_role_body()
        assert re.search(r"Authorization", body), (
            "N-3 REGRESSION: requireRole does not read the Authorization header. "
            "Native-app bearer requests will 401 — the auth seam is broken."
        )

    def test_require_role_creates_bearer_client(self) -> None:
        """requireRole must construct a fresh supabase client authenticated
        with the bearer token (mirroring requireUserSession /
        requireReviewerSession), not just rely on the cookie-bound client."""
        body = _read_require_role_body()
        # Look for the canonical bearer-client creation pattern
        pattern = r"createClient\(\s*[^)]*Authorization:\s*`Bearer\s*\$\{token\}`"
        assert re.search(pattern, body, re.DOTALL), (
            "N-3 REGRESSION: requireRole has no bearer-fallback client creation. "
            "Native-app callers without a cookie session will get 401 even when a "
            "valid Bearer JWT is attached."
        )

    def test_require_role_cookie_path_preserved(self) -> None:
        """The web/cookie flow must still work — the bearer fallback is
        ADDITIVE, not a replacement. (Regressing this would 401 the web storefront.)"""
        body = _read_require_role_body()
        assert re.search(r"getSupabaseServerClient", body), (
            "N-3 REGRESSION: requireRole lost its cookie-session path. "
            "Web flow (cookie-authenticated requests) would break."
        )

    def test_require_role_profile_lookup_uses_authed_client(self) -> None:
        """The profile.role lookup must use the authed client (cookie or bearer)
        so RLS allows self-profile reads. A revert that hardcodes the cookie
        client here would 403 every bearer-authenticated caller."""
        body = _read_require_role_body()
        # The lookup should NOT be pinned to a getSupabaseServerClient() variable;
        # it should use the authed-client variable that's set in either branch.
        # Heuristic: the `.from('profiles')` call should be preceded (within a few
        # lines) by an `authedClient` reference, not a hardcoded `supabase` var.
        lookup_match = re.search(
            r"(\w+)\s*\.from\(\s*['\"]profiles['\"]\s*\)", body
        )
        assert lookup_match, "N-3: profile lookup not found in requireRole body"
        client_var = lookup_match.group(1)
        assert client_var != "supabase" or "authedClient" in body, (
            "N-3 REGRESSION: profile lookup uses a hardcoded cookie-only client "
            f"({client_var!r}); bearer-authenticated users would 403 because RLS "
            "blocks the cross-user profile read."
        )


@pytest.mark.parametrize("guard_name", [
    "requireFarmerSession",
    "requireCustomerSession",
])
class TestRoleSessionGuardsDelegateToFixedRequireRole:
    """The 19 native-facing routes call requireFarmerSession /
    requireCustomerSession, which delegate to requireRole. If someone refactors
    those wrappers to inline a different (cookie-only) path, the bearer fallback
    silently stops flowing through the routes — catch it here."""

    def test_guard_delegates_to_requireRole(self, guard_name: str) -> None:
        src = _read_full_source()
        # Match: export async function requireFarmerSession(...) { ... return requireRole(...)
        m = re.search(
            rf"export\s+async\s+function\s+{guard_name}\s*\([^)]*\)\s*:\s*"
            rf"[^{{]*\{{[^}}]*return\s+requireRole",
            src,
            re.DOTALL,
        )
        assert m, (
            f"N-3 REGRESSION: {guard_name} no longer delegates to requireRole. "
            f"Bearer fallback may not flow through routes guarded by {guard_name}."
        )
