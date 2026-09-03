"""
test_phase4_security.py  (CORRECTED + EXTENDED)

Phase 4 P0s: S-2 (RLS), S-4 (checkout IDOR), MK-10 (marketing service_role),
A-3 (cross-border PII), M-5 (cert pinning).

Fixes vs the external submission:
- REPO_ROOT default used eager parents[4] evaluation (IndexError whenever the
  file sits shallower than 4 levels). Now lazy + env-overridable.
- S-2 table list extended from 14 entries (11 base tables) to the full 24
  base tables a complete chain audit found without RLS.
- NEW regression guard: admin policies must NOT reference public.user_roles
  (a table that exists only in un-consolidated scripts/sql/23.0 — policies
  referencing it fail on a fresh `supabase db reset`).
- NEW: S-4 guest-path contract tests — process_guest_checkout must exist and
  preserve the documented COD "Pay on Harvest" flow (checkout route is a
  public route; a fail-closed-only RPC would break every guest checkout).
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
    return p.parents[4] if len(p.parents) > 4 else p.parents[-1]


REPO_ROOT = _repo_root()

MIGRATIONS = REPO_ROOT / "supabase" / "migrations"


# ─────────────────────────────────────────────────────────
# S-2: RLS on ALL unprotected tables (24, not 14)
# ─────────────────────────────────────────────────────────

class TestS2MissingRLS:
    """Verify all previously-unprotected tables now have RLS."""

    TABLES_NEEDING_RLS = [
        # from the external submission
        "discount_codes", "discount_code_uses", "escrow_ledger",
        "farm_expenses", "geo_cache", "harvest_logs",
        "intelligence_vault_partitioned", "iv_2026_06",
        "iv_2026_07", "iv_2026_08", "listing_readiness_rules",
        "order_status_history", "processed_webhooks", "voice_signatures",
        # extension: full-chain audit findings the submission missed
        "advisory_logs", "arbiter_decisions", "checkout_idempotency",
        "coupon_reservations", "customers", "disease_detections",
        "farmer_notifications", "knowledge_vault", "order_items",
        "products", "scan_sessions", "simulation_state", "sovereign_plots",
    ]

    def test_rls_migration_exists(self):
        mig = MIGRATIONS / "20260825000000_add_missing_rls.sql"
        assert mig.exists(), f"S-2 migration not found: {mig}"

    def test_all_tables_have_rls_in_migration(self):
        mig = MIGRATIONS / "20260825000000_add_missing_rls.sql"
        content = mig.read_text(encoding="utf-8", errors="ignore")
        for table in self.TABLES_NEEDING_RLS:
            assert table in content, (
                f"S-2: Table '{table}' not covered by the RLS migration. "
                f"Anyone with the anon key can SELECT it."
            )

    def test_admin_policies_do_not_reference_user_roles(self):
        """REGRESSION GUARD: user_roles exists ONLY in the never-consolidated
        scripts/sql/23.0. Policies referencing it fail on fresh db reset."""
        mig = MIGRATIONS / "20260825000000_add_missing_rls.sql"
        if not mig.exists():
            pytest.skip("S-2 migration not found")
        content = mig.read_text(encoding="utf-8", errors="ignore")
        code = re.sub(r"--.*$", "", content, flags=re.MULTILINE)
        assert "user_roles" not in code, (
            "S-2 BYPASS: RLS migration references public.user_roles, which "
            "does not exist in the canonical migration chain. CREATE POLICY "
            "will fail on a fresh `supabase db reset` (as run by "
            "db-security-lint.yml). Use auth.jwt()->'app_metadata'->>'role'."
        )

    @pytest.mark.skipif(
        not os.environ.get("JAYEON_DATABASE_URL"),
        reason="Needs JAYEON_DATABASE_URL for live DB verification"
    )
    def test_rls_enabled_on_all_tables_live(self):
        import psycopg2
        conn = psycopg2.connect(os.environ["JAYEON_DATABASE_URL"])
        cur = conn.cursor()
        for table in self.TABLES_NEEDING_RLS:
            cur.execute(
                "SELECT c.relrowsecurity FROM pg_class c "
                "JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE n.nspname = 'public' AND c.relname = %s", (table,))
            result = cur.fetchone()
            if result is None:
                continue
            assert result[0] is True, (
                f"S-2 BYPASS: Table '{table}' does not have RLS enabled."
            )
        cur.close()
        conn.close()


# ─────────────────────────────────────────────────────────
# S-4: process_checkout IDOR + guest-path preservation
# ─────────────────────────────────────────────────────────

class TestS4ProcessCheckoutIDOR:

    def test_idor_fix_migration_exists(self):
        mig = MIGRATIONS / "20260825000001_fix_process_checkout_idor.sql"
        assert mig.exists(), f"S-4 migration not found: {mig}"

    def _migration_content(self) -> str:
        mig = MIGRATIONS / "20260825000001_fix_process_checkout_idor.sql"
        if not mig.exists():
            pytest.skip("S-4 migration not found")
        return mig.read_text(encoding="utf-8", errors="ignore")

    def test_process_checkout_does_not_accept_customer_params(self):
        content = self._migration_content()
        # Extract the process_checkout signature (first CREATE after PART 2)
        m = re.search(
            r"CREATE OR REPLACE FUNCTION public\.process_checkout\s*\(([^)]*)\)",
            content, re.DOTALL)
        assert m, "process_checkout not found in S-4 migration"
        params = m.group(1)
        assert "p_customer_name" not in params, (
            "S-4 BYPASS: process_checkout still accepts p_customer_name."
        )
        assert "p_customer_phone" not in params, (
            "S-4 BYPASS: process_checkout still accepts p_customer_phone."
        )

    def test_auth_uid_fail_closed(self):
        content = self._migration_content()
        assert "auth.uid() IS NULL" in content, (
            "S-4: No fail-closed auth.uid() guard in process_checkout."
        )

    def test_uses_jwt_phone_not_user_metadata(self):
        content = self._migration_content()
        assert "auth.jwt() ->> 'phone'" in content, (
            "S-4 BYPASS: uses user_metadata.phone (client-controllable) "
            "instead of the OTP-verified root 'phone' claim."
        )

    def test_on_conflict_does_not_steal_user_id(self):
        content = self._migration_content()
        assert "WHERE customers.user_id IS NULL" in content, (
            "S-4 BYPASS: ON CONFLICT lacks the WHERE user_id IS NULL guard."
        )

    def test_guest_checkout_function_exists(self):
        """The documented COD guest flow must survive the S-4 fix — the
        checkout route is PUBLIC (no session). A fail-closed-only RPC
        would break every guest checkout."""
        content = self._migration_content()
        assert "CREATE OR REPLACE FUNCTION public.process_guest_checkout" in content, (
            "S-4 REGRESSION: process_guest_checkout missing — the storefront's "
            "documented COD 'Pay on Harvest' flow (public route, phone-identity "
            "customers) would break for every unauthenticated caller."
        )

    def test_persister_dual_path_dispatch(self):
        persister = (REPO_ROOT / "apps/os-gateway/src/features/checkout/"
                     "order-persister.ts")
        assert persister.is_file()
        src = persister.read_text(encoding="utf-8", errors="ignore")
        assert "process_checkout" in src and "process_guest_checkout" in src, (
            "S-4 REGRESSION: OrderPersister does not dispatch to both RPCs — "
            "either authenticated or guest checkout is broken."
        )


# ─────────────────────────────────────────────────────────
# MK-10: Remove service_role from Marketing Site
# ─────────────────────────────────────────────────────────

class TestMK10MarketingServiceRole:

    def test_no_service_role_in_marketing_site(self):
        triaiiag_dir = REPO_ROOT / "apps/triaiiag-web/src"
        if not triaiiag_dir.exists():
            pytest.skip("triaiiag-web not found")
        violations = []
        for f in triaiiag_dir.rglob("*.ts"):
            content = f.read_text(encoding="utf-8", errors="ignore")
            if "SUPABASE_SERVICE_ROLE_KEY" in content:
                stripped = re.sub(r'//.*$', '', content, flags=re.MULTILINE)
                stripped = re.sub(r'/\*.*?\*/', '', stripped, flags=re.DOTALL)
                if "SUPABASE_SERVICE_ROLE_KEY" in stripped:
                    violations.append(str(f.relative_to(REPO_ROOT)))
        assert not violations, (
            f"MK-10 BYPASS: SUPABASE_SERVICE_ROLE_KEY still used in: {violations}"
        )

    def test_gateway_api_keys_endpoints_exist(self):
        generate_route = (REPO_ROOT / "apps/os-gateway/src/app/api/api-keys/"
                          "generate/route.ts")
        revoke_route = (REPO_ROOT / "apps/os-gateway/src/app/api/api-keys/"
                        "revoke/route.ts")
        assert generate_route.exists(), (
            "MK-10 BYPASS: /api/api-keys/generate route does not exist — "
            "the developer dashboard is broken."
        )
        assert revoke_route.exists(), (
            "MK-10 BYPASS: /api/api-keys/revoke route does not exist."
        )

    def test_api_keys_table_migration_exists(self):
        mig = MIGRATIONS / "20260825000002_api_keys_table.sql"
        assert mig.exists(), (
            "MK-10 BYPASS: api_keys table migration missing — triaiiag-web "
            "queries a table no migration creates."
        )

    def test_revoke_route_has_user_id_filter(self):
        revoke_route = (REPO_ROOT / "apps/os-gateway/src/app/api/api-keys/"
                        "revoke/route.ts")
        if not revoke_route.exists():
            pytest.skip("revoke route not found")
        content = revoke_route.read_text(encoding="utf-8", errors="ignore")
        assert "user_id" in content and ("auth.uid" in content or "user.id" in content), (
            "MK-10 BYPASS: revoke route does not filter by user_id — IDOR possible."
        )


# ─────────────────────────────────────────────────────────
# A-3: Stop Cross-Border PII to Chinese AI
# ─────────────────────────────────────────────────────────

class TestA3CrossBorderPII:

    PROVIDERS_TO_BLOCK = ["deepseek", "qwen", "hanzo-ai/zen"]

    def test_no_deepseek_qwen_in_model_registry(self):
        model_file = REPO_ROOT / "apps/os-gateway/src/lib/ai/model-instances.ts"
        if not model_file.exists():
            pytest.skip("model-instances.ts not found")
        content = model_file.read_text(encoding="utf-8", errors="ignore")
        stripped = re.sub(r'//.*$', '', content, flags=re.MULTILINE)
        stripped = re.sub(r'/\*.*?\*/', '', stripped, flags=re.DOTALL)
        for provider in self.PROVIDERS_TO_BLOCK:
            assert provider.lower() not in stripped.lower(), (
                f"A-3 BYPASS: '{provider}' still registered in "
                f"model-instances.ts — farmer PII (voice transcriptions "
                f"included) routes to this provider."
            )

    def test_no_direct_deepseek_qwen_fetch(self):
        together_file = REPO_ROOT / "apps/os-gateway/src/lib/ai/together-client.ts"
        if not together_file.exists():
            pytest.skip("together-client.ts not found")
        content = together_file.read_text(encoding="utf-8", errors="ignore")
        stripped = re.sub(r'//.*$', '', content, flags=re.MULTILINE)
        stripped = re.sub(r'/\*.*?\*/', '', stripped, flags=re.DOTALL)
        for func in ["directDeepSeekFetch", "directQwenFetch", "directZenFetch"]:
            pattern = rf"export\s+(?:async\s+)?function\s+{func}"
            assert not re.search(pattern, stripped), (
                f"A-3 BYPASS: {func} still exported from together-client.ts."
            )

    def test_pii_stripper_exists(self):
        stripper = REPO_ROOT / "apps/os-gateway/src/lib/security/pii-stripper.ts"
        assert stripper.exists(), (
            "A-3: pii-stripper.ts not found — PII stripping not implemented"
        )

    def test_pii_stripper_covers_aadhaar_and_pan(self):
        stripper = REPO_ROOT / "apps/os-gateway/src/lib/security/pii-stripper.ts"
        if not stripper.exists():
            pytest.skip("pii-stripper.ts not found")
        content = stripper.read_text(encoding="utf-8", errors="ignore")
        assert "aadhaar" in content.lower() or r"\d{4}\s?\d{4}\s?\d{4}" in content, (
            "A-3: PII stripper does not cover Aadhaar numbers."
        )
        assert "pan" in content.lower() and ("[A-Z]{5}" in content or "[A-Za-z]{5}" in content), (
            "A-3: PII stripper does not cover PAN numbers."
        )

    def test_routes_use_pii_stripper(self):
        for rel in [
            "apps/os-gateway/src/app/api/companion/chat/route.ts",
            "apps/os-gateway/src/app/api/diagnose/route.ts",
        ]:
            route = REPO_ROOT / rel
            if not route.exists():
                pytest.skip(f"{rel} not found")
            content = route.read_text(encoding="utf-8", errors="ignore")
            assert "pii-stripper" in content or "stripPIIForAI" in content, (
                f"A-3 BYPASS: {rel} does not use the PII stripper."
            )


# ─────────────────────────────────────────────────────────
# M-5: Certificate Pinning
# ─────────────────────────────────────────────────────────

class TestM5CertPinning:

    CONFIG = (REPO_ROOT / "apps/JayeoneOS-Native/android/app/src/main/res/"
              "xml/network_security_config.xml")

    def test_network_security_config_exists(self):
        assert self.CONFIG.exists(), (
            "M-5 BYPASS: network_security_config.xml not found — no cert pinning"
        )

    def test_pinned_domains_covered(self):
        if not self.CONFIG.exists():
            pytest.skip("network_security_config.xml not found")
        content = self.CONFIG.read_text(encoding="utf-8", errors="ignore")
        for domain in ["supabase.co", "razorpay.com", "vercel.app"]:
            assert domain in content, (
                f"M-5 BYPASS: Domain '{domain}' is not pinned."
            )

    def test_active_pin_sets_have_real_sha256(self):
        """M-5-PH (round-3 audit correction): ACTIVE pin-sets whose digests
        are PLACEHOLDER strings hard-fail TLS on every pinned domain —
        Android rejects a certificate that matches no pin, so a release
        build would be fail-closed but non-functional.

        The OLD assertion ('digest="SHA-256"' in content) passed while the
        config was actively dangerous. The corrected invariant accepts two
        legitimate states and rejects the dangerous one:
          - SAFE: no pin-sets (domains fall back to base-config: system CAs
            only, cleartext denied) — the documented interim posture.
          - SAFE: pin-sets present with real (non-placeholder) SHA-256
            digests — the release posture.
          - FAIL: any active pin-set containing a PLACEHOLDER digest.
        """
        if not self.CONFIG.exists():
            pytest.skip("network_security_config.xml not found")
        content = self.CONFIG.read_text(encoding="utf-8", errors="ignore")
        pin_sets = re.findall(r"<pin-set[^>]*>.*?</pin-set>", content, re.DOTALL)
        for pin_set in pin_sets:
            assert "PLACEHOLDER" not in pin_set.upper(), (
                "M-5-PH: active pin-set contains PLACEHOLDER digests — any "
                "release build will hard-fail TLS to the pinned domains. "
                "Replace with real SPKI SHA-256 base64 digests (see the "
                "file header for the openssl recipe) before re-activating."
            )
            pins = re.findall(r"<pin\s[^>]*>", pin_set)
            assert pins, (
                "M-5: active pin-set contains no <pin> elements."
            )
            for pin in pins:
                assert 'digest="SHA-256"' in pin, (
                    "M-5: pin must use digest=\"SHA-256\" (SPKI hash)."
                )

    def test_pin_set_has_expiration_safety(self):
        """IF pin-sets are active, each MUST carry an expiration attribute —
        the recovery valve if a provider rotates keys. Pin-sets absent
        (placeholder-neutralized) is the documented safe interim state and
        passes; an active pin-set without expiration fails."""
        if not self.CONFIG.exists():
            pytest.skip("network_security_config.xml not found")
        content = self.CONFIG.read_text(encoding="utf-8", errors="ignore")
        pin_set_opens = re.findall(r"<pin-set[^>]*>", content)
        for opening in pin_set_opens:
            assert "expiration=" in opening, (
                "M-5 SAFETY: active pin-set lacks an expiration attribute — "
                "if a provider rotates keys with no expiration valve, all "
                "pinned-domain traffic fails with no recovery path."
            )

    def test_manifest_references_config(self):
        manifest = (REPO_ROOT / "apps/JayeoneOS-Native/android/app/src/main/"
                    "AndroidManifest.xml")
        if not manifest.exists():
            pytest.skip("AndroidManifest.xml not found")
        content = manifest.read_text(encoding="utf-8", errors="ignore")
        assert "networkSecurityConfig" in content, (
            "M-5 BYPASS: manifest does not reference @xml/network_security_config"
        )

    def test_cleartext_traffic_disabled(self):
        if not self.CONFIG.exists():
            pytest.skip("network_security_config.xml not found")
        content = self.CONFIG.read_text(encoding="utf-8", errors="ignore")
        assert 'cleartextTrafficPermitted="false"' in content, (
            "M-5: cleartext HTTP not disabled — MITM possible"
        )
