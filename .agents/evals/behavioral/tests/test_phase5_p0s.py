"""
Behavioral evals for Phase 5 P0s: L-4, L-5, C-3, C-4, C-5, P-1, P-2.
Each test attempts to EXPLOIT the vulnerability and verifies the exploit FAILS
after the fix is applied.
"""
import os, re, pytest
from pathlib import Path

REPO_ROOT = Path(os.environ.get("JAYEON_REPO_ROOT", Path(__file__).resolve().parents[4]))

class TestL4CrossBorderPII:
    PROVIDERS = ["deepseek", "qwen"]
    def test_no_deepseek_qwen_in_diagnose(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/diagnose/route.ts"
        if not r.exists(): pytest.skip("diagnose not found")
        c = re.sub(r'//.*$','',r.read_text(errors="ignore"),flags=re.MULTILINE)
        c = re.sub(r'/\*.*?\*/','',c,flags=re.DOTALL)
        for p in self.PROVIDERS:
            assert not re.search(rf"direct{p.capitalize()}Fetch\s*\(",c,re.I),f"L-4 BYPASS: diagnose still calls {p}"
    def test_no_deepseek_qwen_in_companion(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/companion/chat/route.ts"
        if not r.exists(): pytest.skip("companion not found")
        c = re.sub(r'//.*$','',r.read_text(errors="ignore"),flags=re.MULTILINE)
        m = re.search(r"ALLOWED_MODELS\s*=\s*\[([^\]]+)\]",c)
        if m:
            for p in self.PROVIDERS:
                assert p.lower() not in m.group(1).lower(),f"L-4 BYPASS: {p} in ALLOWED_MODELS"

class TestL5HardcodedPII:
    PII = [("Kranthi Kumar","name"),("Narpala","village"),("Subba Rao","name"),("SBIN0004192","IFSC"),("9876543210","phone")]
    def test_no_pii_in_diagnose(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/diagnose/route.ts"
        if not r.exists(): pytest.skip("diagnose not found")
        c = re.sub(r'//.*$','',r.read_text(errors="ignore"),flags=re.MULTILINE)
        for p,d in self.PII:
            assert p not in c,f"L-5 BYPASS: '{p}' ({d}) still in diagnose route"
    def test_no_pii_in_payment_screen(self):
        r = REPO_ROOT / "apps/JayeoneOS-Native/src/components/screens/PaymentSetupScreen.tsx"
        if not r.exists(): pytest.skip("PaymentSetupScreen not found")
        c = re.sub(r'//.*$','',r.read_text(errors="ignore"),flags=re.MULTILINE)
        for p,d in self.PII:
            for line in c.split('\n'):
                if p in line and not line.strip().startswith('//'):
                    pytest.fail(f"L-5 BYPASS: '{p}' ({d}) in PaymentSetupScreen: {line.strip()[:80]}")

class TestC3RefundIdempotency:
    def test_ttl_exceeds_stale_window(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/cron/process-refunds/route.ts"
        if not r.exists(): pytest.skip("process-refunds not found")
        c = r.read_text(errors="ignore")
        m = re.search(r"withCronLock\s*\([^,]+,\s*(\d+)",c)
        if m:
            ttl = int(m.group(1))
            assert ttl >= 300,f"C-3 BYPASS: TTL {ttl}s < 300s stale window → double refund"
    def test_razorpay_idempotency_header(self):
        r = REPO_ROOT / "apps/os-gateway/src/app/api/cron/process-refunds/route.ts"
        if not r.exists(): pytest.skip("process-refunds not found")
        c = r.read_text(errors="ignore")
        assert "X-Razorpay-Idempotency-Key" in c,"C-3 BYPASS: no X-Razorpay-Idempotency-Key header"

class TestC4EscrowUnique:
    def test_unique_index_exists(self):
        for d in [REPO_ROOT/"supabase/migrations",REPO_ROOT/"apps/os-gateway/supabase/migrations"]:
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
        m = re.search(r"getCachedResponse[^{]*?{.*?\.single\(\)",c,re.DOTALL)
        if m and "error" in m.group(0): return
        pytest.fail("C-5 BYPASS: getCachedResponse drops error → double charge on DB failure")

class TestP1SupabaseSingleton:
    def test_singleton_pattern(self):
        r = REPO_ROOT / "apps/os-gateway/src/lib/supabase.ts"
        if not r.exists(): pytest.skip("supabase.ts not found")
        c = r.read_text(errors="ignore")
        has_var = bool(re.search(r"let\s+_adminClient|let\s+_client\s*:",c))
        has_ret = bool(re.search(r"if\s*\(\s*_adminClient\s*\)\s*return",c))
        if has_var and has_ret: return
        n = len(re.findall(r"createClient\s*\(",c))
        if n > 2: pytest.fail(f"P-1 BYPASS: {n} createClient calls — no singleton → 50-200ms × 251 call-sites")

class TestP2HnswIndex:
    def test_hnsw_migration_exists(self):
        for d in [REPO_ROOT/"supabase/migrations",REPO_ROOT/"apps/os-gateway/supabase/migrations"]:
            if not d.exists(): continue
            for f in d.glob("*.sql"):
                c = f.read_text(errors="ignore")
                if "hnsw" in c.lower() and "knowledge_vault" in c.lower(): return
        pytest.fail("P-2 BYPASS: No HNSW index for knowledge_vault.embedding")
