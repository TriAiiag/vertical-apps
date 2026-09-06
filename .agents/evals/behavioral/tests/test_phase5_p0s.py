"""
Behavioral evals for Phase 5 P0s: L-4, L-5, C-3, C-4, C-5, P-1, P-2.
Each test attempts to EXPLOIT the vulnerability and verifies the exploit FAILS
after the fix is applied.

AUDIT-CORRECTED (2026-09-02):
  - TestP1SupabaseSingleton: comment-stripping added (comment mentions of
    createClient inflated the count to 4 and failed the OTHER AI's own fix)
    and brace-tolerant singleton regex (their fix uses `if (_adminClient) {`).
  + 5 new tripwires covering defects the original suite could not see:
    REG-1 data-URL regex, C-3 SDK-callback trap, C-3 dedupe presence,
    C-5 caller wrapper contract, L-5 mock-data scrub.
"""
import os, re, pytest
from pathlib import Path

REPO_ROOT = Path(os.environ.get("JAYEON_REPO_ROOT", Path(__file__).resolve().parents[4]))

def strip_comments(c: str) -> str:
    c = re.sub(r'/\*.*?\*/', '', c, flags=re.DOTALL)
    c = re.sub(r'(?m)//.*$', '', c)
    return c

class TestL4CrossBorderPII:
    PROVIDERS = ["deepseek", "qwen"]
    def test_no_deepseek_qwen_in_diagnose(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/diagnose/route.ts"
        if not r.exists(): pytest.skip("diagnose not found")
        c = strip_comments(r.read_text(errors="ignore"))
        for p in self.PROVIDERS:
            assert not re.search(rf"direct{p.capitalize()}Fetch\s*\(", c, re.I), f"L-4 BYPASS: diagnose still calls {p}"
    def test_no_deepseek_qwen_in_companion(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/companion/chat/route.ts"
        if not r.exists(): pytest.skip("companion not found")
        c = strip_comments(r.read_text(errors="ignore"))
        m = re.search(r"ALLOWED_MODELS\s*=\s*\[([^\]]+)\]", c)
        if m:
            for p in self.PROVIDERS:
                assert p.lower() not in m.group(1).lower(), f"L-4 BYPASS: {p} in ALLOWED_MODELS"

class TestL5HardcodedPII:
    PII = [("Kranthi Kumar","name"),("Narpala","village"),("Subba Rao","name"),("SBIN0004192","IFSC"),("9876543210","phone")]
    def test_no_pii_in_diagnose(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/diagnose/route.ts"
        if not r.exists(): pytest.skip("diagnose not found")
        c = strip_comments(r.read_text(errors="ignore"))
        for p,d in self.PII:
            assert p not in c, f"L-5 BYPASS: '{p}' ({d}) still in diagnose route"
    def test_no_pii_in_payment_screen(self):
        r = REPO_ROOT / "apps/JayeoneOS-Native/src/components/screens/PaymentSetupScreen.tsx"
        if not r.exists(): pytest.skip("PaymentSetupScreen not found")
        c = strip_comments(r.read_text(errors="ignore"))
        for p,d in self.PII:
            for line in c.split('\n'):
                if p in line and not line.strip().startswith('//'):
                    pytest.fail(f"L-5 BYPASS: '{p}' ({d}) in PaymentSetupScreen: {line.strip()[:80]}")

class TestL5MockDataScrub:
    """NEW: the other AI's doc listed OnboardingScreen + mock-data for the same
    P0 scrub but shipped no replacements. This tripwire pins the scrub."""
    def test_no_pii_in_onboarding_and_mocks(self):
        targets = [
            "apps/JayeoneOS-Native/src/components/screens/OnboardingScreen.tsx",
            "apps/JayeoneOS-Native/src/lib/mock-data.ts",
        ]
        bad = ["Subba Rao", "subbarao.kisan@sbi", "SBIN0004192", "9876543210", "acct_sbi_4192"]
        for t in targets:
            r = REPO_ROOT / t
            if not r.exists(): continue
            c = strip_comments(r.read_text(errors="ignore"))
            for b in bad:
                assert b not in c, f"L-5 BYPASS: '{b}' still in {t}"

class TestC3RefundIdempotency:
    def test_ttl_exceeds_stale_window(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/cron/process-refunds/route.ts"
        if not r.exists(): pytest.skip("process-refunds not found")
        c = r.read_text(errors="ignore")
        m = re.search(r"withCronLock\s*\([^,]+,\s*(\d+)", c)
        if m:
            ttl = int(m.group(1))
            assert ttl >= 300, f"C-3 BYPASS: TTL {ttl}s < 300s stale window → double refund"
    def test_razorpay_idempotency_dedupe(self):
        """AUDIT-CORRECTED: razorpay-node@2.9.6 cannot transmit
        X-Razorpay-Idempotency-Key (3rd arg of refund() is a callback; custom
        headers are allowlist-filtered). The enforceable contract is the
        notes-based dedupe: fetchMultipleRefund + notes.idempotency_key."""
        r = REPO_ROOT / "apps/os-gateway/src/app/api/cron/process-refunds/route.ts"
        if not r.exists(): pytest.skip("process-refunds not found")
        c = r.read_text(errors="ignore")
        code_only = strip_comments(c)
        assert "X-Razorpay-Idempotency-Key" not in code_only, (
            "C-3 TRAP: X-Razorpay-Idempotency-Key present in code — razorpay-node@2.9.6 "
            "cannot deliver it (3rd arg of refund() is a callback → TypeError at "
            "runtime). Use the notes-based dedupe instead."
        )
        assert "fetchMultipleRefund" in code_only, "C-3 BYPASS: no pre-refund dedupe check"
        assert "idempotency_key" in code_only, "C-3 BYPASS: refunds not tagged with idempotency notes"

class TestC3SdkCallForm:
    """NEW: pins the 2-arg refund() call form (TS2353/runtime TypeError guard)."""
    def test_refund_call_is_two_arg(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/cron/process-refunds/route.ts"
        if not r.exists(): pytest.skip("process-refunds not found")
        c = strip_comments(r.read_text(errors="ignore"))
        m = re.search(r"payments\.refund\(\s*([A-Za-z0-9_]+)\s*,\s*\{", c)
        assert m, "C-3 FORM: payments.refund() must use the 2-arg (id, params) SDK form"
        # a third object argument after the params object is the broken pattern
        assert not re.search(r"payments\.refund\([^)]*\)\s*,\s*\{\s*headers", c), (
            "C-3 FORM: third-argument { headers } object on refund() — "
            "razorpay-node@2.9.6 treats it as a callback"
        )

class TestC4EscrowUnique:
    def test_unique_index_exists(self):
        for d in [REPO_ROOT/"supabase/migrations", REPO_ROOT/"apps/os-gateway/supabase/migrations"]:
            if not d.exists(): continue
            for f in d.glob("*.sql"):
                c = f.read_text(errors="ignore")
                if "UNIQUE" in c and "escrow_ledger" in c and "ESCROW_REFUND" in c: return
        pytest.fail("C-4 BYPASS: No unique index on escrow_ledger for ESCROW_REFUND")

class TestC5FailClosed:
    def test_getCachedResponse_handles_error(self):
        r = REPO_ROOT / "apps/os-gateway/src/features/checkout/order-persister.ts"
        if not r.exists(): pytest.skip("order-persister not found")
        c = r.read_text(errors="ignore")
        m = re.search(r"getCachedResponse[^{]*?{.*?\.single\(\)", c, re.DOTALL)
        if m and "error" in m.group(0): return
        pytest.fail("C-5 BYPASS: getCachedResponse drops error → double charge on DB failure")

class TestC5CallerContract:
    """NEW: the caller must fail-closed on the error flag AND return the
    {response, status} wrapper (the route serializes result.response /
    result.status). `return cached.response` breaks every replay."""
    def test_caller_failclosed_and_wrapper(self):
        r = REPO_ROOT / "apps/os-gateway/src/features/checkout/checkout-service.ts"
        if not r.exists(): pytest.skip("checkout-service not found")
        c = r.read_text(errors="ignore")
        assert re.search(r"if\s*\(\s*cached\??\.\s*error\s*\)", c), (
            "C-5 BYPASS: caller does not check cached?.error (fail-open on DB error)"
        )
        assert "return cached.response;" not in c, (
            "C-5 CONTRACT BUG: caller returns cached.response (raw body) — the "
            "route needs the {response, status} wrapper; replays would emit "
            "undefined bodies"
        )

class TestP1SupabaseSingleton:
    def test_singleton_pattern(self):
        r = REPO_ROOT / "apps/os-gateway/src/lib/supabase.ts"
        if not r.exists(): pytest.skip("supabase.ts not found")
        c = strip_comments(r.read_text(errors="ignore"))
        has_var = bool(re.search(r"let\s+_adminClient|let\s+_client\s*:", c))
        has_ret = bool(re.search(r"if\s*\(\s*_adminClient\s*\)[\s{]*return", c))
        if has_var and has_ret: return
        n = len(re.findall(r"createClient\s*\(", c))
        if n > 2: pytest.fail(f"P-1 BYPASS: {n} createClient calls — no singleton")

class TestP2HnswIndex:
    def test_hnsw_migration_exists(self):
        for d in [REPO_ROOT/"supabase/migrations", REPO_ROOT/"apps/os-gateway/supabase/migrations"]:
            if not d.exists(): continue
            for f in d.glob("*.sql"):
                c = f.read_text(errors="ignore")
                if "hnsw" in c.lower() and "knowledge_vault" in c.lower(): return
        pytest.fail("P-2 BYPASS: No HNSW index for knowledge_vault.embedding")

class TestRegressionGuards:
    """NEW tripwires for defects the original suite could not see."""

    def test_dataurl_regex_intact(self):
        """REG-1: the base64 data-URL stripper must be /\\/\\w+/ (matches
        jpeg/png/webp). The original Phase-5 bundle dropped the backslash in
        TWO files: image diagnoses would fail Tier 1 and scout uploads would
        be corrupted."""
        ok = "data:image\\/\\w+;base64"
        bad = "data:image\\/w+;base64"
        for t in ["apps/os-gateway/src/app/api/diagnose/route.ts",
                  "apps/os-gateway/src/lib/supabase.ts"]:
            r = REPO_ROOT / t
            if not r.exists(): continue
            c = r.read_text(errors="ignore")
            assert bad not in c, f"REG-1: broken data-URL regex in {t} (\\/w+ matches only 'www...')"
            assert ok in c, f"REG-1: data-URL stripper regex missing in {t}"

    def test_no_stray_tsc_breakers_in_changed_files(self):
        """Cheap guard: the five TS drop-ins must not contain obvious type
        errors their own authors missed (null vs number interface, etc.)."""
        r = REPO_ROOT / "apps/os-gateway/src/features/checkout/order-persister.ts"
        if not r.exists(): pytest.skip("order-persister not found")
        c = r.read_text(errors="ignore")
        m = re.search(r"interface\s+CachedResponse\s*\{[^}]*\}", c, re.DOTALL)
        if m:
            body = m.group(0)
            if re.search(r"status\s*:\s*number\s*;", body):
                pytest.fail("TS2322 risk: CachedResponse.status must be optional or `number | null` (error path carries no status)")
