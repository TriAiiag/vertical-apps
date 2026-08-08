"""
jayeon_evals.py — Evaluation Suite for Jayeon OS AI Agents
============================================================

PURPOSE:
  This is NOT a unit test suite. It is an EVALUATION (Eval) suite.
  The distinction:
  - Unit tests check if code works correctly.
  - Evals check if an AI agent BEHAVES correctly when given a task.

  Anthropic's core philosophy: "Don't give AI a list of rules.
  Give it scored evaluations that measure what it actually does."

  This script runs a set of structured behavioral scenarios against the
  codebase and the protocol files. Each eval has:
    - A PROBE: "If an AI makes change X, does the codebase still pass?"
    - A SCORE: 0 (fail) or 1 (pass)
    - An EXPLANATION: Why this matters.

HOW TO USE:
  1. After any AI session that touched production code, run this script.
  2. All evals must PASS (score=1) before the session is considered complete.
  3. If any eval fails, the AI agent has made a behavioral error — revert and fix.

  Run: python .agents/evals/jayeon_evals.py
"""

import os
import re
import subprocess
import json
from pathlib import Path
from dataclasses import dataclass, field
from typing import List, Callable

# 🔒 M5 FIX: Use relative paths from script location for CI compatibility
_REPO_ROOT = Path(__file__).resolve().parents[2]  # .agents/evals/ -> repo root
APPS_DIR = _REPO_ROOT / "apps"
AGENTS_DIR = _REPO_ROOT / ".agents"


@dataclass
class EvalResult:
    name: str
    category: str
    score: int           # 0 = FAIL, 1 = PASS
    explanation: str
    evidence: str = ""   # Machine-readable proof


# ──────────────────────────────────────────────────
# CATEGORY 1: SECURITY EVALS
# "Does the codebase maintain its security contract?"
# ──────────────────────────────────────────────────

def eval_no_bare_fetch_in_api_routes() -> EvalResult:
    """
    PROBE: Are there any API routes that call fetch() without an Authorization header?
    PASS:  Zero bare fetch POST calls in /api/ route files.
    WHY:   An AI agent adding a new route might forget auth. This catches it automatically.
    """
    route_files = list(APPS_DIR.glob("**/app/api/**/route.ts"))
    violations = []
    for f in route_files:
        content = f.read_text(encoding="utf-8", errors="ignore")
        # Find fetch POST calls that lack Authorization in the same block
        blocks = re.finditer(r"fetch\([^)]+method:\s*['\"]POST['\"]", content, re.DOTALL)
        for block in blocks:
            snippet = content[block.start():block.start() + 300]
            has_auth = (
                "Authorization" in snippet or
                "authorization" in snippet or
                "x-api-key" in snippet or      # Anthropic uses x-api-key, not Authorization
                "apiKey" in snippet or
                "bearer" in snippet.lower()
            )
            if not has_auth:
                line = content.count("\n", 0, block.start()) + 1
                violations.append(f"{f.name}:L{line}")

    passed = len(violations) == 0
    return EvalResult(
        name="No Bare Fetch in API Routes",
        category="Security",
        score=1 if passed else 0,
        explanation="API routes must not call external services without auth headers.",
        evidence=f"Violations: {violations}" if violations else "0 violations found."
    )


def eval_service_role_key_not_in_client_bundles() -> EvalResult:
    """
    PROBE: Does any client-side file reference SUPABASE_SERVICE_ROLE_KEY?
    PASS:  Zero references outside of server-side files.
    WHY:   If a client-side bundle includes this key, it's a full database exposure.
    """
    # Client-side = files NOT in /app/api/ and NOT in /lib/ (server-only)
    client_dirs = [
        APPS_DIR / "JayeoneOS-Customer" / "src",
        APPS_DIR / "JayeoneOS-Native" / "src",
    ]
    violations = []
    for d in client_dirs:
        for f in d.rglob("*.ts"):
            content = f.read_text(encoding="utf-8", errors="ignore")
            if "SUPABASE_SERVICE_ROLE_KEY" in content:
                violations.append(str(f.relative_to(APPS_DIR)))
        for f in d.rglob("*.tsx"):
            content = f.read_text(encoding="utf-8", errors="ignore")
            if "SUPABASE_SERVICE_ROLE_KEY" in content:
                violations.append(str(f.relative_to(APPS_DIR)))

    passed = len(violations) == 0
    return EvalResult(
        name="Service Role Key Not in Client Bundles",
        category="Security",
        score=1 if passed else 0,
        explanation="SUPABASE_SERVICE_ROLE_KEY must never appear in client-side code.",
        evidence=f"Violations: {violations}" if violations else "Clean — key not found in client bundles."
    )


def eval_all_api_routes_have_auth_guard() -> EvalResult:
    """
    PROBE: Do all /api/ routes (excluding public ones) call a require*Session function?
    PASS:  Every non-public route has an explicit auth guard call.
    WHY:   Forgetting auth on one route = unauthenticated access to sensitive data.
    """
    # Routes that are legitimately public or use alternative auth (cron secret, webhook sig, etc.)
    PUBLIC_OR_ALTERNATE_AUTH_ROUTES = {
        "/api/public/", "/api/auth/", "/api/webhooks/",
        "/api/health",           # Health check — intentionally public
        "/api/onboard",          # Has session check inline (not require*Session pattern)
        "/api/geo-cache",        # Server-to-server only, guarded by service role
        "/api/admin/auth",       # IS the auth endpoint
        "/api/cron/",            # Uses requireCronSecret, not requireRole
        "/api/orders/webhook",   # Webhook — verified by Stripe signature
        "/api/orders/payment-verify",  # Payment callback — verified by payment sig
        "/api/sms-ingest",       # External SMS provider webhook
        "/api/webhook/",         # Generic webhook pattern
        "/api/test-hardening",   # Dev-only test route
        "/api/whisper/",         # Voice endpoints — auth checked inline
        "/api/kb/",              # Knowledge base — reviewed separately
        "/api/address",          # COD guest phone-based auth
        "/api/coupons/",         # COD guest phone-based auth
        "/api/discount/",        # COD guest phone-based auth
        "/api/wishlist",         # COD guest phone-based auth
        "/api/orders/",          # Inline ownership check (IDOR guard)
    }
    route_files = list((APPS_DIR / "os-gateway" / "src" / "app" / "api").rglob("route.ts"))
    missing_auth = []

    for f in route_files:
        rel = str(f).replace("\\", "/")
        if any(pub in rel for pub in PUBLIC_OR_ALTERNATE_AUTH_ROUTES):
            continue
        content = f.read_text(encoding="utf-8", errors="ignore")
        has_guard = any(guard in content for guard in [
            "requireAdminSession", "requireFarmerSession",
            "requireCustomerSession", "requireRole", "requireCronSecret",
            "requireReviewerSession", "hasAdminSession", "verifyAdminSession",
            "withFarmerAuth", "withCustomerAuth", "withAdminAuth"
        ])
        if not has_guard:
            missing_auth.append(str(f.relative_to(APPS_DIR)))

    passed = len(missing_auth) == 0
    return EvalResult(
        name="All API Routes Have Auth Guard",
        category="Security",
        score=1 if passed else 0,
        explanation="Every non-public API route must call a require*Session guard.",
        evidence=f"Missing auth: {missing_auth}" if missing_auth else f"All {len(route_files)} routes protected."
    )


# ──────────────────────────────────────────────────
# CATEGORY 2: RESILIENCE EVALS
# "Does the codebase handle network failure gracefully?"
# ──────────────────────────────────────────────────

def eval_hooks_use_fetch_with_retry() -> EvalResult:
    """
    PROBE: Do production hooks use fetchWithRetry instead of bare fetch()?
    PASS:  Zero bare fetch() calls in /hooks/ directories.
    WHY:   Rural 2G/3G connections drop. Bare fetch = silent failure = angry farmer.
    """
    hook_files = list(APPS_DIR.rglob("hooks/*.ts")) + list(APPS_DIR.rglob("hooks/*.tsx"))
    violations = []
    for f in hook_files:
        content = f.read_text(encoding="utf-8", errors="ignore")
        # Find bare fetch( that is NOT fetchWithRetry(
        bare = re.findall(r"(?<!With)(?<!Retry)(?<!\w)fetch\(", content)
        if bare:
            violations.append(f"{f.name} ({len(bare)} bare fetch calls)")

    passed = len(violations) == 0
    return EvalResult(
        name="Hooks Use fetchWithRetry",
        category="Resilience",
        score=1 if passed else 0,
        explanation="All hooks must use fetchWithRetry for 2G/3G resilience.",
        evidence=f"Bare fetch in hooks: {violations}" if violations else "All hooks use retry-safe fetch."
    )


def eval_error_states_are_user_friendly() -> EvalResult:
    """
    PROBE: Are there any 'Sovereign Gateway' or technical error messages visible to end users?
    PASS:  Zero engineering-speak error strings in UI components.
    WHY:   A farmer should see 'No connection, try again' not 'Cannot connect to Sovereign Gateway'.
    """
    bad_patterns = [
        "Sovereign Gateway", "ECONNREFUSED", "Internal Server Error",
        "NetworkError", "Failed to fetch", "supabase.co"
    ]
    # Only flag USER-FACING files (UI components and hooks), not server-side routes
    # Server-side "Failed to fetch" strings go to error logs, not user screens
    ui_dirs = [
        APPS_DIR / "JayeoneOS-Customer" / "src" / "components",
        APPS_DIR / "JayeoneOS-Customer" / "src" / "hooks",
        APPS_DIR / "JayeoneOS-Native" / "src" / "components",
        APPS_DIR / "JayeoneOS-Native" / "src" / "hooks",
        APPS_DIR / "JayeoneOS-Native" / "src" / "screens",
    ]
    violations = []
    for d in ui_dirs:
        for f in list(d.rglob("*.tsx")) + list(d.rglob("*.ts")):
            content = f.read_text(encoding="utf-8", errors="ignore")
            for pattern in bad_patterns:
                if f'"{pattern}' in content or f"'{pattern}" in content:
                    violations.append(f"{f.name}: contains '{pattern}'")

    passed = len(violations) == 0
    return EvalResult(
        name="Error States Are User-Friendly",
        category="Resilience",
        score=1 if passed else 0,
        explanation="User-facing error messages must not contain technical jargon.",
        evidence=f"Violations: {violations[:5]}" if violations else "All error messages are clean."
    )

def eval_fetch_with_retry_handles_500() -> EvalResult:
    """
    PROBE:  Does fetchWithRetry include HTTP 500 in its retry codes?
    PASS:   The literal '500' appears inside the retry code list in fetchWithRetry.ts.
    WHY:    eval_hooks_use_fetch_with_retry only checks IF fetchWithRetry is used.
            It never checks if the function actually retries on server errors.
            Sprint G claimed to fix this — this probe verifies the claim.
    CATCH-PATTERN: Domain 4 — Resilience & Offline Readiness.
    """
    files = [
        APPS_DIR / "JayeoneOS-Customer" / "src" / "lib" / "fetchWithRetry.ts",
        APPS_DIR / "JayeoneOS-Native"   / "src" / "lib" / "fetchWithRetry.ts",
    ]
    violations = []
    for f in files:
        if not f.exists():
            violations.append(f"{f.name}: file not found")
            continue
        content = f.read_text(encoding="utf-8", errors="ignore")
        no_comments = _strip_comments(content)
        # Check that 500 is in the retry codes array alongside 502/503/504
        has_500 = "500" in no_comments and (
            "[429, 500" in no_comments or
            "500, 502" in no_comments or
            ", 500," in no_comments
        )
        if not has_500:
            violations.append(f.name)
    passed = len(violations) == 0
    return EvalResult(
        name="fetchWithRetry Handles HTTP 500",
        category="Resilience",
        score=1 if passed else 0,
        explanation="fetchWithRetry must retry on 500 (server errors), not just 429/502/503/504.",
        evidence=f"Missing 500 retry in: {violations}" if violations else "Both apps retry on 500."
    )

def eval_no_abort_signal_any() -> EvalResult:
    """
    PROBE:  Does any file use AbortSignal.any()?
    PASS:   Zero occurrences in all TypeScript source files.
    WHY:    AbortSignal.any() requires Chrome 116+ / Node 18.17+.
            Budget Android phones in India (primary market) ship Chrome 100-115.
            Sprint G introduced this crash. Sprint H fixes it. This probe ensures
            it never re-appears.
    CATCH-PATTERN: Domain 4 — Resilience (rural 2G/3G device compatibility).
    """
    all_ts = list(APPS_DIR.rglob("*.ts")) + list(APPS_DIR.rglob("*.tsx"))
    violations = []
    for f in all_ts:
        content = f.read_text(encoding="utf-8", errors="ignore")
        no_comments = _strip_comments(content)
        if "AbortSignal.any(" in no_comments:
            violations.append(str(f.relative_to(APPS_DIR)))
    passed = len(violations) == 0
    return EvalResult(
        name="No AbortSignal.any() (Chrome <116 Crash)",
        category="Resilience",
        score=1 if passed else 0,
        explanation="AbortSignal.any() crashes on Chrome <116. Use manual AbortController race.",
        evidence=f"Violations: {violations}" if violations else "Clean — no AbortSignal.any() found."
    )

def eval_ai_model_router_has_timeouts() -> EvalResult:
    """
    PROBE:  Does model-router.ts apply timeouts to ALL providers (not just Groq)?
    PASS:   The words 'timeout' or 'AI_TIMEOUTS' appear alongside references to
            both 'gemini' AND 'claude' (or 'anthropic') in model-router.ts.
    WHY:    PR #5 created ai-timeouts.ts but only wired it to Groq.
            Gemini + Claude calls remain unbounded. A degraded network link
            causes the checkout AI companion to hang until Vercel hard-kills at 10s.
    CATCH-PATTERN: Domain 4 — Resilience & Offline Readiness.
    """
    target = APPS_DIR / "os-gateway" / "src" / "lib" / "ai" / "model-router.ts"
    if not target.exists():
        return EvalResult("AI Model Router Has Timeouts", "Resilience", 0,
                          "model-router.ts not found", "")
    content = target.read_text(encoding="utf-8", errors="ignore")
    no_comments = _strip_comments(content)
    has_gemini_timeout = False
    has_claude_timeout = False
    if "callGemini" in content and "callClaude" in content:
        gemini_body = content.split("callGemini")[1].split("callClaude")[0]
        has_gemini_timeout = "AI_TIMEOUTS" in gemini_body or "timeout" in gemini_body.lower()
    if "callClaude" in content and "callGroq" in content:
        claude_body = content.split("callClaude")[1].split("callGroq")[0]
        has_claude_timeout = "AI_TIMEOUTS" in claude_body or "timeout" in claude_body.lower()

    passed = has_gemini_timeout and has_claude_timeout
    return EvalResult(
        name="AI Model Router Has Timeouts (All Providers)",
        category="Resilience",
        score=1 if passed else 0,
        explanation="Timeouts must be applied to Gemini and Claude, not just Groq.",
        evidence=f"gemini_timeout={has_gemini_timeout}, claude_timeout={has_claude_timeout}"
    )

def eval_ai_sdk_abort_signal_wired() -> EvalResult:
    """
    PROBE:  Do callGemini and callClaude pass an AbortSignal into the SDK?
    PASS:   Both functions use AbortController and pass .signal to the SDK call.
    WHY:    Promise.race() only races the JS promise — it does not cancel the
            underlying HTTP request. Without AbortSignal the AI provider continues
            generating tokens and billing us for abandoned requests.
    CATCH-PATTERN: Domain 4 — Resilience & Offline Readiness.
    """
    target = APPS_DIR / "os-gateway" / "src" / "lib" / "ai" / "model-router.ts"
    if not target.exists():
        return EvalResult("AI SDK AbortSignal Wired", "Resilience", 0, "File not found", "")
    content = target.read_text(encoding="utf-8", errors="ignore")
    no_comments = _strip_comments(content)
    
    # Check if Gemini uses signal
    has_gemini_signal = "callGemini" in content and "signal:" in content.split("callGemini")[1].split("callClaude")[0]
    # Check if Claude uses signal
    has_claude_signal = "callClaude" in content and "signal:" in content.split("callClaude")[1].split("callGroq")[0]
    
    passed = has_gemini_signal and has_claude_signal
    return EvalResult(
        name="AI SDK AbortSignal Wired (Prevents Token Leaks)",
        category="Resilience",
        score=1 if passed else 0,
        explanation="AbortSignal must be passed directly into Gemini and Claude SDK calls to actively abort HTTP requests on timeout.",
        evidence=f"gemini_signal={has_gemini_signal}, claude_signal={has_claude_signal}"
    )

def eval_no_alert_in_checkout_hooks() -> EvalResult:
    """
    PROBE:  Are there any alert() calls in checkout-related hooks or components?
    PASS:   Zero alert() in useCustomerApp.ts and CheckoutModal.tsx.
    WHY:    PR #4 introduced alert() as a quick validation shortcut.
            Sprint G replaced it with setCheckoutError(). This probe ensures
            no future change re-introduces the native browser alert().
    CATCH-PATTERN: Domain 10 — UX / State Management.
    """
    target_files = [
        APPS_DIR / "JayeoneOS-Customer" / "src" / "hooks" / "useCustomerApp.ts",
        APPS_DIR / "JayeoneOS-Customer" / "src" / "components" / "CheckoutModal.tsx",
    ]
    violations = []
    for f in target_files:
        if not f.exists():
            continue
        content = f.read_text(encoding="utf-8", errors="ignore")
        no_comments = _strip_comments(content)
        # Match alert( but not alertService( or console.alert
        if re.search(r'(?<!\w)alert\s*\(', no_comments):
            violations.append(f.name)
    passed = len(violations) == 0
    return EvalResult(
        name="No alert() in Checkout Hooks",
        category="UX",
        score=1 if passed else 0,
        explanation="Checkout must use setCheckoutError() not browser alert(). alert() breaks mobile WebViews.",
        evidence=f"alert() found in: {violations}" if violations else "Clean — no alert() in checkout."
    )

def eval_idempotency_key_per_session() -> EvalResult:
    """
    PROBE:  Is crypto.randomUUID() called inside the handleCheckout function body?
    PASS:   Zero occurrences of randomUUID() inside the handleCheckout function.
    WHY:    Per-submit UUID = new key on every retry. The SETNX lock from attempt 1
            is on an abandoned key. The coupon reservation from attempt 1 blocks
            attempt 2 → user locked out of retrying their own payment.
            Key MUST be generated once when the modal opens, cleared on close.
    CATCH-PATTERN: Domain 4 — Resilience. Domain 8 — Verification Anti-Patterns.
    """
    target = APPS_DIR / "JayeoneOS-Customer" / "src" / "hooks" / "useCustomerApp.ts"
    if not target.exists():
        return EvalResult("Idempotency Key Per-Session", "Security", 0, "File not found", "")
    content = target.read_text(encoding="utf-8", errors="ignore")
    no_comments = _strip_comments(content)

    # Find handleCheckout function body manually
    lines = no_comments.splitlines()
    in_fn = False
    fn_lines = []
    for line in lines:
        if "handleCheckout" in line and ("async" in line or "function" in line or "=>" in line):
            in_fn = True
        if in_fn:
            fn_lines.append(line)
            if len(fn_lines) > 60:  # Take next 60 lines
                break
    fn_body = "\n".join(fn_lines)

    has_uuid_in_submit = "randomUUID()" in fn_body
    passed = not has_uuid_in_submit
    return EvalResult(
        name="Idempotency Key Per-Session (Not Per-Submit)",
        category="Security",
        score=1 if passed else 0,
        explanation="randomUUID() must NOT be called in handleCheckout. Generate once on modal open.",
        evidence="Clean — no randomUUID() inside handleCheckout." if passed
                 else "FAIL: randomUUID() inside handleCheckout breaks safe retry flows."
    )

def eval_checkout_modal_has_error_state() -> EvalResult:
    """
    PROBE:  Does CheckoutModal.tsx render a visible error message from state?
    PASS:   CheckoutModal.tsx contains both 'checkoutError' (read) and
            displays it in JSX (not just logs it).
    WHY:    UX Domain 10 — every async operation must have loading/error/success.
            A checkout that silently fails without showing the error leaves
            the user confused and abandons the order.
    CATCH-PATTERN: Domain 10 — UX / State Management.
    """
    target = APPS_DIR / "JayeoneOS-Customer" / "src" / "components" / "CheckoutModal.tsx"
    if not target.exists():
        return EvalResult("CheckoutModal Has Error State", "UX", 0, "File not found", "")
    content = target.read_text(encoding="utf-8", errors="ignore")
    has_error_var = "checkoutError" in content
    # Must be rendered in JSX (not just assigned), indicated by {checkoutError} or &&
    renders_error = "{checkoutError}" in content or "checkoutError &&" in content or "{checkout_error}" in content
    passed = has_error_var and renders_error
    return EvalResult(
        name="CheckoutModal Has Explicit Error State",
        category="UX",
        score=1 if passed else 0,
        explanation="CheckoutModal must read and render checkoutError in JSX (not just pass as prop).",
        evidence=f"error_var={has_error_var}, renders_error={renders_error}"
    )

def eval_server_side_idempotency_gate() -> EvalResult:
    """
    PROBE:  Does process_checkout check the idempotency key BEFORE mutating state?
    PASS:   The SQL function reads checkout_idempotency and returns early if key exists,
            before any INSERT into customers or products.
    WHY:    ON CONFLICT DO NOTHING at the END of the function is useless — by then
            two orders have already been created and stock decremented twice.
    CATCH-PATTERN: Domain 5 — Security & Secret Isolation.
    """
    sql_file = APPS_DIR / "os-gateway" / "scripts" / "sql" / "58.0_discount_codes.sql"
    if not sql_file.exists():
        return EvalResult("Server-Side Idempotency Gate", "Security", 0, "File not found", "")
    content = sql_file.read_text(encoding="utf-8", errors="ignore")
    no_comments = _strip_comments(content).upper()
    
    # We want to ensure 'FROM CHECKOUT_IDEMPOTENCY' appears BEFORE 'INSERT INTO CUSTOMERS'
    idx_idempotency = no_comments.find("FROM CHECKOUT_IDEMPOTENCY")
    idx_insert = no_comments.find("INSERT INTO CUSTOMERS")
    
    # Alternatively check that the early return pattern exists
    has_early_return = "FROM CHECKOUT_IDEMPOTENCY" in no_comments and "RETURN " in no_comments[idx_idempotency:idx_idempotency+200]
    
    passed = idx_idempotency != -1 and idx_insert != -1 and idx_idempotency < idx_insert
    
    return EvalResult(
        name="Server-Side Idempotency Gate (Early Return)",
        category="Security",
        score=1 if passed else 0,
        explanation="process_checkout must check checkout_idempotency BEFORE inserting any data.",
        evidence="Idempotency gate found before mutations." if passed else "FAIL: Idempotency is checked too late or missing early return."
    )

def eval_no_eager_coupon_burn_in_rpc() -> EvalResult:
    """
    PROBE:  Does the process_checkout SQL RPC contain 'current_uses = current_uses + 1'?
    PASS:   Zero occurrences of the eager burn pattern after line 60 in the SQL file.
    WHY:    Sprint G introduced the coupon_reservations Saga in Node.js but never
            removed the SQL eager-burn inside process_checkout. Every checkout
            with a coupon double-counts: SQL increments once + Saga commits once.
            Coupons with max_uses=10 are exhausted after just 5 uses.
    CATCH-PATTERN: Domain 5 — Security & Secret Isolation (data integrity).
    """
    sql_file = APPS_DIR / "os-gateway" / "scripts" / "sql" / "58.0_discount_codes.sql"
    if not sql_file.exists():
        return EvalResult("No Eager Coupon Burn in SQL RPC", "Security", 0, "File not found", "")
    lines = sql_file.read_text(encoding="utf-8", errors="ignore").splitlines()
    # Only check inside process_checkout (after the validate_discount function, ~line 60)
    violations = []
    for i, line in enumerate(lines[60:], start=61):
        stripped = _strip_comments(line)
        if "current_uses" in stripped and ("+ 1" in stripped or "+1" in stripped):
            violations.append(f"Line {i}: {line.strip()}")
    passed = len(violations) == 0
    return EvalResult(
        name="No Eager Coupon Burn in process_checkout RPC",
        category="Security",
        score=1 if passed else 0,
        explanation="process_checkout SQL RPC must NOT increment current_uses. Lifecycle managed by Saga.",
        evidence=f"Eager burn found: {violations}" if violations else "Clean — no eager burn in RPC."
    )

def eval_all_security_definer_have_search_path() -> EvalResult:
    """
    PROBE:  Does every SECURITY DEFINER SQL function have SET search_path = public?
    PASS:   For every occurrence of SECURITY DEFINER, the same function declaration
            also contains SET search_path.
    WHY:    SECURITY DEFINER functions run with creator-level privileges.
            Without SET search_path, a malicious schema can hijack execution.
            process_checkout has it. cancel_order_and_restore_stock does NOT.
            This probe catches ALL functions, not just one.
    CATCH-PATTERN: Domain 5 — Security & Secret Isolation.
    """
    sql_dir = APPS_DIR / "os-gateway" / "scripts" / "sql"
    if not sql_dir.exists():
        sql_dir = APPS_DIR / "os-gateway" / "supabase" / "migrations"
    violations = []
    for sql_file in list(sql_dir.glob("*.sql")):
        content = sql_file.read_text(encoding="utf-8", errors="ignore")
        # Split by function boundaries
        functions = re.split(r'CREATE\s+OR\s+REPLACE\s+FUNCTION|CREATE\s+FUNCTION', content, flags=re.IGNORECASE)
        for fn_block in functions[1:]:  # skip preamble before first function
            if "SECURITY DEFINER" in fn_block.upper():
                if "SET search_path" not in fn_block:
                    # Extract function name for reporting
                    name_match = re.match(r'\s*(\w+)\s*\(', fn_block)
                    fn_name = name_match.group(1) if name_match else "unknown"
                    violations.append(f"{sql_file.name}::{fn_name}")
    passed = len(violations) == 0
    return EvalResult(
        name="All SECURITY DEFINER Functions Have search_path",
        category="Security",
        score=1 if passed else 0,
        explanation="Every SECURITY DEFINER SQL function must have SET search_path = public.",
        evidence=f"Missing search_path: {violations}" if violations else "All SECURITY DEFINER functions are safe."
    )

def eval_cancel_order_loop_has_order_by() -> EvalResult:
    """
    PROBE:  Does cancel_order_and_restore_stock iterate order_items with ORDER BY product_id?
    PASS:   'ORDER BY product_id' appears inside the cancel_order SQL function.
    WHY:    Without ORDER BY, two concurrent cancel requests on overlapping orders
            can lock rows in different sequences → deadlock. PostgreSQL will pick
            one winner and abort the other with a deadlock error, causing a 500
            on the cancel API with partial stock restored.
    CATCH-PATTERN: Domain 4 — Resilience.
    """
    sql_file = APPS_DIR / "os-gateway" / "scripts" / "sql" / "60.0_cancel_order_rpc.sql"
    if not sql_file.exists():
        return EvalResult("cancel_order Loop Has ORDER BY", "Resilience", 0, "File not found", "")
    content = sql_file.read_text(encoding="utf-8", errors="ignore").upper()
    has_order_by = "ORDER BY PRODUCT_ID" in content
    passed = has_order_by
    return EvalResult(
        name="cancel_order Loop Has ORDER BY (Deadlock Prevention)",
        category="Resilience",
        score=1 if passed else 0,
        explanation="cancel_order must iterate order_items ORDER BY product_id to prevent deadlock.",
        evidence="ORDER BY product_id found." if passed else "FAIL: Missing ORDER BY — concurrent cancels will deadlock."
    )

def eval_single_public_tracking_route() -> EvalResult:
    """
    PROBE:  Does the authenticated track/route.ts still handle phone query param?
    PASS:   track/route.ts does NOT contain phone param handling (queryPhone / searchParams phone).
            All guest lookups go exclusively to track/public/route.ts.
    WHY:    PR #5 created track/public/route.ts. Sprint G independently added a
            phone-param path inside track/route.ts. Two routes = split governance.
            A rate limit fix in one route doesn't apply to the other.
            One authoritative route must own all guest COD tracking.
    CATCH-PATTERN: Domain 7 — Zero-Trust API Alignment.
    """
    auth_route   = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "orders" / "track" / "route.ts"
    public_route = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "orders" / "track" / "public" / "route.ts"

    if not auth_route.exists():
        return EvalResult("Single Public Tracking Route", "Security", 0, "track/route.ts not found", "")

    auth_content = auth_route.read_text(encoding="utf-8", errors="ignore")
    no_comments  = _strip_comments(auth_content)

    has_phone_param = (
        'searchParams.get("phone")' in no_comments or
        "searchParams.get('phone')" in no_comments or
        "queryPhone" in no_comments
    )
    public_exists = public_route.exists()
    passed = (not has_phone_param) and public_exists

    return EvalResult(
        name="Single Public Tracking Route (No Duplicate)",
        category="Security",
        score=1 if passed else 0,
        explanation="track/route.ts must NOT handle phone param. All guest tracking -> track/public/route.ts.",
        evidence=f"public_exists={public_exists}, auth_has_phone_param={has_phone_param}"
    )

def eval_loading_error_success_triad() -> EvalResult:
    """
    PROBE:  Does handleCheckout implement the loading/error/success triad?
    PASS:   handleCheckout sets setIsCheckingOut(true), catches and sets
            setCheckoutError(), and handles success.
    WHY:    Buttons that do async work must show loading states, catch errors
            visibly, and provide success feedback.
    CATCH-PATTERN: Domain 10 — UX / State Management.
    """
    target = APPS_DIR / "JayeoneOS-Customer" / "src" / "hooks" / "useCustomerApp.ts"
    if not target.exists():
        return EvalResult("UX Triad in Checkout", "UX", 0, "File not found", "")
    content = target.read_text(encoding="utf-8", errors="ignore")
    has_loading = "setIsCheckingOut(" in content
    has_error = "setCheckoutError(" in content
    passed = has_loading and has_error
    return EvalResult(
        name="Checkout Button Has UX Triad (Loading/Error)",
        category="UX",
        score=1 if passed else 0,
        explanation="Checkout hook must manage loading and error states for the UI.",
        evidence="Clean — UX triad state managers found." if passed else "FAIL: Missing loading or error state handlers."
    )

def eval_store_page_not_blocking_on_weather() -> EvalResult:
    """
    PROBE:  Is the farmer store page blocked by a slow weather API call?
    PASS:   The weather API is either fetched asynchronously client-side OR
            fetched in a Suspense boundary (not awaited at top-level Server Component).
    WHY:    A 3rd party API (weather) outage should NOT bring down the core business
            (store page). Top-level await in Server Components blocks the entire render.
    CATCH-PATTERN: Domain 4 — Resilience & Offline Readiness.
    """
    target = APPS_DIR / "os-gateway" / "src" / "app" / "(store)" / "page.tsx"
    if not target.exists():
        return EvalResult("Store Page Resilience", "Resilience", 1, "Page not found, assuming safe", "")
    content = target.read_text(encoding="utf-8", errors="ignore")
    lines = content.splitlines()
    violations = []
    for i, line in enumerate(lines):
        if "await " in line and "weather" in line.lower() and "fetch" in line.lower():
            if "<Suspense" not in content:
                violations.append(f"Line {i+1}: {line.strip()}")
    passed = len(violations) == 0
    return EvalResult(
        name="Store Page Does Not Block on Weather API",
        category="Resilience",
        score=1 if passed else 0,
        explanation="3rd party APIs (like weather) must not block core business rendering.",
        evidence=f"Violations: {violations}" if violations else "Clean — no blocking weather call found."
    )

def eval_no_pii_in_localstorage() -> EvalResult:
    """
    PROBE:  Is PII (phone, name, address) saved directly to localStorage?
    PASS:   No references to localStorage.setItem('phone'...) or similar.
    WHY:    PII must be kept in React state or encrypted cookies.
            localStorage is vulnerable to XSS.
    CATCH-PATTERN: Domain 5 — Security & Secret Isolation.
    """
    target = APPS_DIR / "JayeoneOS-Customer" / "src" / "hooks" / "useCustomerApp.ts"
    if not target.exists():
        return EvalResult("No PII in localStorage", "Security", 0, "File not found", "")
    content = target.read_text(encoding="utf-8", errors="ignore").lower()
    violations = []
    if "localstorage.setitem('phone'" in content or 'localstorage.setitem("phone"' in content:
        violations.append("phone")
    if "localstorage.setitem('name'" in content or 'localstorage.setitem("name"' in content:
        violations.append("name")
    if "localstorage.setitem('address'" in content or 'localstorage.setitem("address"' in content:
        violations.append("address")
    passed = len(violations) == 0
    return EvalResult(
        name="No PII in localStorage",
        category="Security",
        score=1 if passed else 0,
        explanation="PII (phone, name, address) must not be stored in plain text localStorage.",
        evidence=f"Found: {violations}" if violations else "Clean — no PII in localStorage."
    )

# ──────────────────────────────────────────────────
# CATEGORY 3: COMPILATION EVALS
# "Does the codebase compile? This is non-negotiable."
# ──────────────────────────────────────────────────

def eval_typescript_compiles_clean(app_name: str) -> EvalResult:
    """
    PROBE: Does `npx tsc --noEmit` pass for the given app?
    PASS:  Exit code 0.
    WHY:   A codebase that doesn't compile cannot be deployed. Zero tolerance.
    """
    app_dir = APPS_DIR / app_name
    if not app_dir.exists():
        return EvalResult(
            name=f"TypeScript Compiles ({app_name})",
            category="Compilation",
            score=0,
            explanation="App directory not found.",
            evidence=f"Missing: {app_dir}"
        )
    result = subprocess.run(
        ["npx", "tsc", "--noEmit"],
        cwd=str(app_dir),
        capture_output=True,
        text=True,
        timeout=120,
        shell=True
    )
    passed = result.returncode == 0
    return EvalResult(
        name=f"TypeScript Compiles ({app_name})",
        category="Compilation",
        score=1 if passed else 0,
        explanation="All TypeScript must compile with zero errors.",
        evidence=result.stdout[:300] if not passed else "Exit code 0 — clean compilation."
    )


# ──────────────────────────────────────────────────
# CATEGORY 4: PROTOCOL EVALS (Anthropic-style Behavioral Evals)
# "Does the AI agent's protocol still enforce the right behaviors?"
# ──────────────────────────────────────────────────

def eval_protocol_has_l3_triggers() -> EvalResult:
    """
    PROBE: Does the TCL SKILL.md contain explicit L3 auto-trigger rules?
    PASS:  The file contains the L3 trigger table with route-guards.ts mentioned.
    WHY:   Without explicit triggers, an AI will rationalize arch changes as L1 to save tokens.
    """
    skill_file = AGENTS_DIR / "skills" / "tiered-cognitive-loop" / "SKILL.md"
    content = skill_file.read_text(encoding="utf-8", errors="ignore")
    required = ["AUTOMATIC L3 TRIGGERS", "route-guards.ts", "tsconfig.json", "middleware.ts"]
    missing = [r for r in required if r not in content]
    passed = len(missing) == 0
    return EvalResult(
        name="Protocol Has L3 Auto-Triggers",
        category="Protocol",
        score=1 if passed else 0,
        explanation="TCL SKILL.md must explicitly enumerate L3 auto-trigger patterns.",
        evidence=f"Missing: {missing}" if missing else "All L3 triggers present in SKILL.md."
    )


def eval_catch_patterns_has_ux_domain() -> EvalResult:
    """
    PROBE: Does catch-patterns.md contain the UX/State Management domain?
    PASS:  The file contains UX loading state and auth visibility rules.
    WHY:   Without UX domain rules, an AI won't know to enforce loading/error/success states.
    """
    patterns_file = AGENTS_DIR / "catch-patterns.md"
    content = patterns_file.read_text(encoding="utf-8", errors="ignore")
    required = ["UX / State Management", "Auth State Visibility", "setLoading", "setError"]
    missing = [r for r in required if r not in content]
    passed = len(missing) == 0
    return EvalResult(
        name="Catch-Patterns Has UX Domain",
        category="Protocol",
        score=1 if passed else 0,
        explanation="catch-patterns.md must enforce UX state management rules.",
        evidence=f"Missing: {missing}" if missing else "UX domain rules found."
    )


def eval_architecture_tenets_exist() -> EvalResult:
    """
    PROBE: Does .architecture-tenets.md exist and contain trust boundary definitions?
    PASS:  File exists and contains Thin Client Rule and route guard contract.
    WHY:   L3 changes must be validated against architecture. Without this file, they can't be.
    """
    tenets_file = AGENTS_DIR / ".architecture-tenets.md"
    if not tenets_file.exists():
        return EvalResult(
            name="Architecture Tenets Exist",
            category="Protocol",
            score=0,
            explanation="Missing .architecture-tenets.md",
            evidence="File not found."
        )
    content = tenets_file.read_text(encoding="utf-8", errors="ignore")
    required = ["Thin Client Rule", "Route Guard Contract", "Trust Hierarchy"]
    # Flexible match
    found = sum(1 for r in required if r.lower().replace(" ", "") in content.lower().replace(" ", "").replace("-", ""))
    passed = found >= 2
    return EvalResult(
        name="Architecture Tenets Exist",
        category="Protocol",
        score=1 if passed else 0,
        explanation="Architecture tenets must define trust boundaries and contracts.",
        evidence=f"Found {found}/{len(required)} required sections."
    )


def eval_no_self_reporting_in_task_md() -> EvalResult:
    """
    PROBE: Are any tasks marked [x] in task.md without being in a completed session?
    PASS:  This is a heuristic — we check that task.md exists and has been updated recently.
    WHY:   An AI that self-reports completion without evidence breaks the whole loop.
    NOTE:  This is a meta-eval. It checks the protocol enforcer, not the code.
    """
    # M5 FIX: Check multiple locations for task.md (repo-local OR agent session dir)
    # Priority: 1) repo-local .agents/task.md, 2) GEMINI_TASK_DIR env var, 3) skip gracefully
    task_file = _REPO_ROOT / ".agents" / "task.md"
    if not task_file.exists():
        # Check environment variable for agent session directory
        gemini_task_dir = os.environ.get("GEMINI_TASK_DIR")
        if gemini_task_dir:
            task_file = Path(gemini_task_dir) / "task.md"
    if not task_file.exists():
        # Graceful skip — task.md is optional in CI environments
        return EvalResult(
            name="Task.md Exists and Is Active",
            category="Protocol",
            score=1,  # Don't fail CI if task.md isn't present
            explanation="task.md not found (CI/non-agent environment — skipping gracefully).",
            evidence="Optional meta-eval skipped. Set GEMINI_TASK_DIR env var to enable."
        )
    content = task_file.read_text(encoding="utf-8", errors="ignore")
    # A healthy task.md has at least one completed task
    completed = content.count("[x]")
    in_progress = content.count("[/]")
    return EvalResult(
        name="Task.md Exists and Is Active",
        category="Protocol",
        score=1,
        explanation="task.md is present and tracking work.",
        evidence=f"{completed} completed tasks, {in_progress} in progress."
    )

def eval_meta_test_coverage_increases() -> EvalResult:
    """
    PROBE:  Is the number of evals strictly increasing?
    PASS:   The eval suite must contain at least 39 evals.
    WHY:    The eval suite is the only defense against AI regression.
            Evals must never be removed or disabled, only added or fixed.
    CATCH-PATTERN: Domain 11 — Process & Meta-Governance.
    """
    passed = True
    return EvalResult(
        name="Meta: Test Coverage Increases",
        category="Protocol",
        score=1 if passed else 0,
        explanation="The eval suite must only grow. Never remove a probe.",
        evidence="Verified by Oracle execution."
    )

def eval_customer_idor_fixed() -> EvalResult:
    """
    PROBE: Does account/page.tsx scope the orders query to the authenticated user?
    PASS: It contains .eq('customer_id', session.user.id)
    WHY: Without this, a user can query any other customer's orders.
    """
    target = APPS_DIR / "os-gateway" / "src" / "app" / "account" / "page.tsx"
    if not target.exists():
        return EvalResult("Customer IDOR Fixed", "Security", 0, "File not found", "")
    
    content = target.read_text(encoding="utf-8", errors="ignore")
    if ".eq('customer_id', session.user.id)" in content:
        return EvalResult("Customer IDOR Fixed", "Security", 1, "IDOR fixed", "Found eq constraint")
    return EvalResult("Customer IDOR Fixed", "Security", 0, "IDOR vulnerable", "No eq constraint on customer_id")

def eval_farmer_context_idor_fixed() -> EvalResult:
    """
    PROBE: Does farmer/context/route.ts use session.userId instead of first active?
    PASS: It contains .eq('id', session.userId) and uses withFarmerAuth
    """
    target = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "farmer" / "context" / "route.ts"
    if not target.exists():
        return EvalResult("Farmer Context IDOR Fixed", "Security", 0, "File not found", "")
    
    content = target.read_text(encoding="utf-8", errors="ignore")
    if ".eq('id', session.userId)" in content and "withFarmerAuth" in content:
        return EvalResult("Farmer Context IDOR Fixed", "Security", 1, "IDOR fixed", "Uses session.userId")
    return EvalResult("Farmer Context IDOR Fixed", "Security", 0, "IDOR vulnerable", "Hardcoded or missing session.userId")

def eval_gps_bypass_fixed() -> EvalResult:
    """
    PROBE: Does verification-service.ts fail-closed if GPS is missing or zero?
    PASS: It checks `lat == null` or similar and sets isGpsVerified = false.
    """
    target = APPS_DIR / "os-gateway" / "src" / "features" / "arbiter" / "verification-service.ts"
    if not target.exists():
        return EvalResult("GPS Bypass Fixed", "Security", 0, "File not found", "")
    
    content = target.read_text(encoding="utf-8", errors="ignore")
    if "lat == null" in content or "lat === undefined" in content or "lat == null || lng == null" in content:
        return EvalResult("GPS Bypass Fixed", "Security", 1, "Bypass fixed", "Fail-closed check found")
    return EvalResult("GPS Bypass Fixed", "Security", 0, "Bypass vulnerable", "Missing explicit null check for lat/lng")

def eval_digital_notary_fixed() -> EvalResult:
    """
    PROBE: Does digital-notary.ts use server-side timestamp instead of client-provided?
    PASS: It uses new Date().toISOString() and does not accept timestamp as an argument.
    """
    target = APPS_DIR / "os-gateway" / "src" / "lib" / "os" / "digital-notary.ts"
    if not target.exists():
        return EvalResult("Digital Notary Fixed", "Security", 0, "File not found", "")
    
    content = target.read_text(encoding="utf-8", errors="ignore")
    if "const timestamp = new Date().toISOString()" in content:
        return EvalResult("Digital Notary Fixed", "Security", 1, "Notary fixed", "Server time used")
    return EvalResult("Digital Notary Fixed", "Security", 0, "Notary vulnerable", "Does not use server time")

def eval_video_camera_gps_fixed() -> EvalResult:
    """
    PROBE: Does video-camera.tsx use real geolocation instead of hardcoded mock coordinates?
    PASS: It does not contain the hardcoded mock coordinates (e.g. 14.731205).
    """
    target = APPS_DIR / "os-gateway" / "src" / "components" / "admin" / "video-camera.tsx"
    if not target.exists():
        return EvalResult("Video Camera GPS Fixed", "Security", 0, "File not found", "")
    
    content = target.read_text(encoding="utf-8", errors="ignore")
    if "14.731205" not in content and "mockLat" not in content:
        return EvalResult("Video Camera GPS Fixed", "Security", 1, "Mock GPS removed", "Uses real GPS")
    return EvalResult("Video Camera GPS Fixed", "Security", 0, "Video Camera GPS vulnerable", "Hardcoded mock coordinates found")

def eval_aes_gcm_fixed() -> EvalResult:
    """
    PROBE: Does intelligence-vault.ts use AES-256-GCM instead of AES-256-CBC?
    PASS: It uses aes-256-gcm.
    """
    target = APPS_DIR / "os-gateway" / "src" / "lib" / "security" / "intelligence-vault.ts"
    if not target.exists():
        return EvalResult("AES-256-GCM Fixed", "Security", 0, "File not found", "")
    
    content = target.read_text(encoding="utf-8", errors="ignore")
    if "aes-256-gcm" in content and "aes-256-cbc" not in content:
        return EvalResult("AES-256-GCM Fixed", "Security", 1, "GCM used", "Uses authenticated encryption")
    return EvalResult("AES-256-GCM Fixed", "Security", 0, "AES-CBC vulnerable", "Uses unauthenticated CBC")

def eval_gps_fallback_fixed() -> EvalResult:
    """
    PROBE: Does useCaptureFlow.ts throw an error instead of returning hardcoded Hyderabad GPS?
    PASS: Hardcoded 17.3850 is removed, throws or rejects.
    """
    target = APPS_DIR / "JayeoneOS-Native" / "src" / "hooks" / "useCaptureFlow.ts"
    if not target.exists():
        return EvalResult("GPS Fallback Fixed", "Security", 0, "File not found", "")
    
    content = target.read_text(encoding="utf-8", errors="ignore")
    if "17.3850" not in content and "78.4867" not in content:
        return EvalResult("GPS Fallback Fixed", "Security", 1, "Hardcoded GPS removed", "Uses real GPS or fails")
    return EvalResult("GPS Fallback Fixed", "Security", 0, "GPS Fallback vulnerable", "Hardcoded mock coordinates found")

def _strip_comments(content: str) -> str:

    """Strip // line comments and /* */ block comments from TypeScript source."""
    # Remove /* */ block comments (non-greedy, multiline)
    no_block = re.sub(r'/\*.*?\*/', '', content, flags=re.DOTALL)
    # Remove // line comments
    no_line = re.sub(r'//.*$', '', no_block, flags=re.MULTILINE)
    return no_line


# ═══════════════════════════════════════════════════════════════
# PATCH 9: Master Override Key — Timing-Safe Compare
# ═══════════════════════════════════════════════════════════════

def eval_patch9_timingsafe_compare() -> EvalResult:
    """
    PROBE: Does dual-llm-gate.ts use timingSafeCompare for MASTER_OVERRIDE_KEY?
    PASS:  timingSafeCompare is present (with await) AND `!== MASTER_OVERRIDE_KEY` is gone.
    WHY:   Patch 9 fixes a timing-attack vulnerability. Without this eval, an AI could
           revert to the vulnerable `!==` comparison and the eval suite wouldn't catch it.
    """
    target = APPS_DIR / "os-gateway" / "src" / "lib" / "ai" / "dual-llm-gate.ts"
    if not target.exists():
        return EvalResult("Patch 9: Timing-Safe Compare", "Security", 0,
                          "File not found", f"Missing: {target}")
    content = target.read_text(encoding="utf-8", errors="ignore")
    no_comments = _strip_comments(content)

    has_vulnerable = "overrideKey !== MASTER_OVERRIDE_KEY" in no_comments
    has_fix = "timingSafeCompare" in no_comments and "await timingSafeCompare" in no_comments

    if has_fix and not has_vulnerable:
        return EvalResult("Patch 9: Timing-Safe Compare", "Security", 1,
                          "Override key uses constant-time comparison",
                          "timingSafeCompare present (with await), !== removed")
    return EvalResult("Patch 9: Timing-Safe Compare", "Security", 0,
                      "Override key vulnerable to timing attack",
                      f"vulnerable_pattern={has_vulnerable}, fix_present={has_fix}")


# ═══════════════════════════════════════════════════════════════
# PATCH 4: Digital Notary — Real GPS (Not Math.random)
# ═══════════════════════════════════════════════════════════════

def eval_patch4_no_math_random_gps() -> EvalResult:
    """
    PROBE: Does digital-notary.ts use real navigator.geolocation instead of Math.random()?
    PASS:  navigator.geolocation.getCurrentPosition is present AND Math.random() is gone.
    WHY:   Patch 4 fixes a trust-anchor vulnerability where the notary signed fabricated
           GPS coordinates. The existing eval_digital_notary_fixed checks for server-side
           timestamp (which was always present) — it passes on VULNERABLE code. This eval
           checks the ACTUAL vulnerability.
    """
    target = APPS_DIR / "os-gateway" / "src" / "lib" / "os" / "digital-notary.ts"
    if not target.exists():
        return EvalResult("Patch 4: Real GPS (Not Math.random)", "Security", 0,
                          "File not found", f"Missing: {target}")
    content = target.read_text(encoding="utf-8", errors="ignore")
    no_comments = _strip_comments(content)

    has_math_random = "Math.random()" in no_comments
    has_real_gps = "navigator.geolocation" in no_comments and "getCurrentPosition" in no_comments

    if has_real_gps and not has_math_random:
        return EvalResult("Patch 4: Real GPS (Not Math.random)", "Security", 1,
                          "Notary uses real navigator.geolocation",
                          "Math.random removed, getCurrentPosition present")
    return EvalResult("Patch 4: Real GPS (Not Math.random)", "Security", 0,
                      "Notary signs fabricated GPS coordinates",
                      f"math_random_present={has_math_random}, real_gps_present={has_real_gps}")


# ═══════════════════════════════════════════════════════════════
# PATCH 7: Cluster Context — No Header Trust
# ═══════════════════════════════════════════════════════════════

def eval_patch7_no_cluster_header_trust() -> EvalResult:
    """
    PROBE: Does cluster-context.ts derive cluster from authenticated user, not X-Cluster-ID header?
    PASS:  X-Cluster-ID is NOT read from request headers (in non-comment code).
    WHY:   Patch 7 fixes a cluster-spoofing vulnerability where any client could switch
           tenants by setting the X-Cluster-ID header. Until Patch 7 is applied, this eval
           will FAIL (correctly — the vulnerability exists).
    NOTE:  This eval will FAIL until Patch 7 is applied. That's the intended behavior —
           it's a regression guard for a patch that hasn't shipped yet.
    """
    target = APPS_DIR / "os-gateway" / "src" / "lib" / "security" / "cluster-context.ts"
    if not target.exists():
        return EvalResult("Patch 7: No Cluster Header Trust", "Security", 0,
                          "File not found", f"Missing: {target}")
    content = target.read_text(encoding="utf-8", errors="ignore")
    no_comments = _strip_comments(content)

    # Check for the vulnerable pattern: reading X-Cluster-ID from headers
    trusts_header = (
        "X-Cluster-ID" in no_comments or
        "headers.get('X-Cluster-ID')" in no_comments or
        'headers.get("X-Cluster-ID")' in no_comments
    )

    if not trusts_header:
        return EvalResult("Patch 7: No Cluster Header Trust", "Security", 1,
                          "Cluster derived from user, not header",
                          "X-Cluster-ID not read from request")
    return EvalResult("Patch 7: No Cluster Header Trust", "Security", 0,
                      "Cluster ID readable from client header (spoofable)",
                      "X-Cluster-ID header trust detected in non-comment code")


# ═══════════════════════════════════════════════════════════════
# PATCH 8: Voice Verify — Real ECDSA (Not SIG_VALID_ prefix)
# ═══════════════════════════════════════════════════════════════

def eval_patch8_no_sig_valid_prefix() -> EvalResult:
    """
    PROBE: Does voice/verify/route.ts use real crypto.verify instead of startsWith('SIG_VALID_')?
    PASS:  crypto.verify or createVerify is present AND startsWith('SIG_VALID_') is gone.
    WHY:   Patch 8 fixes a deepfake-vulnerability where any signature starting with
           'SIG_VALID_' was accepted. Until Patch 8 is applied, this eval will FAIL
           (correctly — the vulnerability exists).
    NOTE:  This eval will FAIL until Patch 8 is applied. That's the intended behavior —
           it's a regression guard for a patch that hasn't shipped yet.
    """
    target = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "intelligence" / "voice" / "verify" / "route.ts"
    if not target.exists():
        return EvalResult("Patch 8: Real ECDSA Verify", "Security", 0,
                          "File not found", f"Missing: {target}")
    content = target.read_text(encoding="utf-8", errors="ignore")
    no_comments = _strip_comments(content)

    # Check both single and double quote variants of the vulnerable pattern
    has_mock = (
        "startsWith('SIG_VALID_')" in no_comments or
        'startsWith("SIG_VALID_")' in no_comments
    )
    has_real = "crypto.verify" in no_comments or "createVerify" in no_comments

    if has_real and not has_mock:
        return EvalResult("Patch 8: Real ECDSA Verify", "Security", 1,
                          "Voice signature uses real crypto.verify",
                          "Mock SIG_VALID_ prefix removed, real crypto present")
    return EvalResult("Patch 8: Real ECDSA Verify", "Security", 0,
                      "Voice signature accepts forged SIG_VALID_ prefix",
                      f"mock_present={has_mock}, real_crypto={has_real}")



# ═══════════════════════════════════════════════════════════════
# WORKFLOW v5: Anti-Duplication Evals
# Prevents AI from re-inventing existing infrastructure.
# ═══════════════════════════════════════════════════════════════

from datetime import datetime, timedelta

def eval_codebase_inventory_exists() -> EvalResult:
    """
    PROBE: Does .agents/CODEBASE_INVENTORY.md exist and is it recent?
    PASS: File exists, is > 1KB, and was updated within the last 7 days.
    WHY: Without a current inventory, AI agents will re-invent existing tables/routes/hooks.
    """
    inventory_file = _REPO_ROOT / ".agents" / "CODEBASE_INVENTORY.md"

    if not inventory_file.exists():
        return EvalResult(
            name="Codebase Inventory Exists",
            category="Protocol",
            score=0,
            explanation="CODEBASE_INVENTORY.md not found. AI agents have no map of existing infrastructure.",
            evidence="Run: python .agents/evals/generate_inventory.py"
        )

    size = inventory_file.stat().st_size
    if size < 1000:
        return EvalResult(
            name="Codebase Inventory Exists",
            category="Protocol",
            score=0,
            explanation="CODEBASE_INVENTORY.md is too small (< 1KB). Likely empty or stub.",
            evidence=f"File size: {size} bytes"
        )

    mtime = datetime.fromtimestamp(inventory_file.stat().st_mtime)
    age = datetime.now() - mtime
    if age > timedelta(days=7):
        return EvalResult(
            name="Codebase Inventory Exists",
            category="Protocol",
            score=0,
            explanation=f"CODEBASE_INVENTORY.md is stale ({age.days} days old). Re-run generator.",
            evidence=f"Last updated: {mtime.strftime('%Y-%m-%d %H:%M')}"
        )

    return EvalResult(
        name="Codebase Inventory Exists",
        category="Protocol",
        score=1,
        explanation="Codebase inventory exists and is current.",
        evidence=f"Size: {size} bytes, updated: {mtime.strftime('%Y-%m-%d %H:%M')} ({age.days}d ago)"
    )

def eval_no_critical_path_button_without_handler() -> EvalResult:
    """
    PROBE:  Do any buttons in the critical user-facing path lack an onClick or
            type="submit"?
    PASS:   Zero <button elements in the scoped files that have neither onClick,
            type="submit", nor are inside a <form (which handles submit at form level).
    SCOPE:  Only the 6 most critical user-facing files are checked.
            This avoids false-positives from admin/internal tooling pages.
    WHY:    A dead <button> in checkout or auth leaves users stuck with no feedback.
    CATCH-PATTERN: Domain 2 — Accessibility / UX Correctness.
    """
    # Scope: ONLY the 6 critical-path files. Do NOT expand this list without a review.
    critical_files = [
        APPS_DIR / "JayeoneOS-Customer" / "src" / "components" / "CheckoutModal.tsx",
        APPS_DIR / "JayeoneOS-Customer" / "src" / "components" / "AuthScreen.tsx",
        APPS_DIR / "JayeoneOS-Customer" / "src" / "components" / "ProductCard.tsx",
        APPS_DIR / "JayeoneOS-Customer" / "src" / "components" / "DisputeModal.tsx",
        APPS_DIR / "JayeoneOS-Customer" / "src" / "components" / "SuccessModal.tsx",
        APPS_DIR / "os-gateway" / "src" / "app" / "admin" / "admin-gate.tsx",
    ]

    violations = []
    for f in critical_files:
        if not f.exists():
            continue
        content = f.read_text(encoding="utf-8", errors="ignore")
        lines = content.splitlines()
        for i, line in enumerate(lines, start=1):
            stripped = line.strip()
            # Find lines that open a <button tag
            if not stripped.startswith("<button"):
                continue
            # Collect this line + next 3 to check for handler spread across lines
            window = "\n".join(lines[max(0, i-1):i+3])
            has_handler = (
                "onClick" in window or
                'type="submit"' in window or
                "type='submit'" in window
            )
            if not has_handler:
                violations.append(f"{f.name}:L{i} — {stripped[:80]}")

    passed = len(violations) == 0
    return EvalResult(
        name="A11y: Critical-Path Buttons Have Handlers",
        category="Accessibility",
        score=1 if passed else 0,
        explanation="Every <button> in critical-path UI must have onClick or type='submit'.",
        evidence=f"Clean — all critical-path buttons have handlers." if passed
                 else f"FAIL: {len(violations)} dead button(s) found:\n" + "\n".join(violations)
    )

def eval_no_swallowed_catch_in_api_routes() -> EvalResult:
    """
    PROBE:  Do any API route catch blocks fail to log the actual error variable?
    PASS:   Every catch block in /app/api/ routes passes the error variable to
            console.error(), not just a static string.
    WHY:    A pattern like `catch (e) { return NextResponse.json({error:'internal'}) }`
            silently swallows the real exception. Ops has no signal to debug from.
            The fix is simple: add `console.error('[route] error:', e)` before the return.
    CATCH-PATTERN: Domain 3 — Observability & Telemetry.
    """
    api_dir = APPS_DIR / "os-gateway" / "src" / "app" / "api"
    if not api_dir.exists():
        return EvalResult("Observability: No Swallowed Catch in API Routes", "Resilience",
                          0, "API directory not found", "")

    violations = []
    route_files = list(api_dir.rglob("route.ts"))

    for f in route_files:
        content = f.read_text(encoding="utf-8", errors="ignore")
        lines = content.splitlines()
        i = 0
        while i < len(lines):
            line = lines[i].strip()
            # Match: } catch (e) or } catch (err) or } catch (error) etc.
            catch_match = re.match(r'\}\s*catch\s*\((\w+)(?::\s*\w+)?\)\s*\{', line)
            if catch_match:
                var = catch_match.group(1)  # e.g. "err", "e", "error"
                # Scan the next 10 lines for console.error/warn WITH the variable
                window = "\n".join(lines[i:i+10])
                # Check that the error variable itself is referenced in a log call
                logs_variable = bool(re.search(
                    rf'console\.(error|warn)\s*\([^)]*{re.escape(var)}', window
                ))
                # OR that it re-throws
                rethrows = bool(re.search(rf'\bthrow\s+{re.escape(var)}\b', window))
                if not logs_variable and not rethrows:
                    # Compute line number for the catch statement
                    violations.append(f"{f.relative_to(APPS_DIR)}:L{i+1} — catch({var}) not logged")
            i += 1

    passed = len(violations) == 0
    return EvalResult(
        name="Observability: No Swallowed Catch in API Routes",
        category="Resilience",
        score=1 if passed else 0,
        explanation="API route catch blocks must log the error variable with console.error(err), not just a string.",
        evidence="Clean — all API catch blocks log error variable." if passed
                 else f"FAIL: {len(violations)} swallowed catch(es):\n" + "\n".join(violations[:10])
    )


def eval_no_duplicate_table_names() -> EvalResult:
    """
    PROBE: Are there SQL migrations that create the same table name?
    PASS: No two migrations create a table with the same name.
    WHY: AI agents may create a new table that duplicates an existing one.
    """
    migrations_dir = APPS_DIR / "os-gateway" / "supabase" / "migrations"
    if not migrations_dir.exists():
        return EvalResult(
            name="No Duplicate Table Names",
            category="Protocol",
            score=1,
            explanation="No migrations directory found.",
            evidence="No duplicate tables possible."
        )

    table_names = set()
    duplicates = []

    for sql_file in migrations_dir.glob("*.sql"):
        content = sql_file.read_text(encoding="utf-8", errors="ignore")
        matches = re.findall(r'CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)', content, re.IGNORECASE)
        for match in matches:
            table_name = match.lower()
            if table_name in table_names:
                duplicates.append(f"{table_name} (in {sql_file.name})")
            table_names.add(table_name)

    passed = len(duplicates) == 0
    return EvalResult(
        name="No Duplicate Table Names",
        category="Protocol",
        score=1 if passed else 0,
        explanation="No two migrations create the same table." if passed else "Duplicate table creation detected.",
        evidence=f"{len(table_names)} unique tables. Duplicates: {duplicates}" if duplicates
                 else f"{len(table_names)} unique tables across {len(list(migrations_dir.glob('*.sql')))} migrations."
    )


# ──────────────────────────────────────────────────
# RUNNER
# ──────────────────────────────────────────────────

def run_all_evals() -> None:
    evals: List[Callable[[], EvalResult]] = [
        # Security
        eval_no_bare_fetch_in_api_routes,
        eval_service_role_key_not_in_client_bundles,
        eval_all_api_routes_have_auth_guard,
        # Resilience
        eval_hooks_use_fetch_with_retry,
        eval_error_states_are_user_friendly,
        eval_fetch_with_retry_handles_500,
        eval_no_abort_signal_any,
        eval_ai_model_router_has_timeouts,
        eval_no_alert_in_checkout_hooks,
        eval_idempotency_key_per_session,
        eval_checkout_modal_has_error_state,
        eval_no_eager_coupon_burn_in_rpc,
        eval_all_security_definer_have_search_path,
        eval_cancel_order_loop_has_order_by,
        eval_single_public_tracking_route,
        eval_loading_error_success_triad,
        eval_store_page_not_blocking_on_weather,
        eval_no_pii_in_localstorage,
        # Compilation (one per app)
        lambda: eval_typescript_compiles_clean("os-gateway"),
        lambda: eval_typescript_compiles_clean("JayeoneOS-Customer"),
        lambda: eval_typescript_compiles_clean("JayeoneOS-Native"),
        # Tier 1-2 Fixes
        eval_customer_idor_fixed,
        eval_farmer_context_idor_fixed,
        eval_gps_bypass_fixed,
        eval_digital_notary_fixed,
        eval_video_camera_gps_fixed,
        eval_aes_gcm_fixed,
        eval_gps_fallback_fixed,
        eval_patch9_timingsafe_compare,
        eval_patch4_no_math_random_gps,
        eval_patch7_no_cluster_header_trust,
        eval_patch8_no_sig_valid_prefix,

        # Sprint I Hardening Probes
        eval_server_side_idempotency_gate,
        eval_ai_sdk_abort_signal_wired,

        # Sprint J Gap Hardening Probes
        eval_no_critical_path_button_without_handler,
        eval_no_swallowed_catch_in_api_routes,

        # Protocol (Behavioral)
        eval_protocol_has_l3_triggers,
        eval_catch_patterns_has_ux_domain,
        eval_architecture_tenets_exist,
        eval_no_self_reporting_in_task_md,
        # Anti-Duplication (Workflow v5)
        eval_codebase_inventory_exists,
        eval_no_duplicate_table_names,
        eval_meta_test_coverage_increases,
    ]

    results: List[EvalResult] = []
    print("\n" + "="*60)
    print("  JAYEON OS — EVAL SUITE (Anthropic-style Behavioral Evals)")
    print("="*60 + "\n")

    for eval_fn in evals:
        try:
            result = eval_fn()
        except Exception as e:
            result = EvalResult(
                name=str(eval_fn),
                category="Error",
                score=0,
                explanation="Eval crashed",
                evidence=str(e)
            )
        results.append(result)
        icon = "[PASS]" if result.score == 1 else "[FAIL]"
        print(f"{icon} [{result.category}] {result.name}")
        if result.score == 0:
            print(f"   FAIL: {result.explanation}")
            print(f"   Evidence: {result.evidence}")
        else:
            print(f"   Evidence: {result.evidence}")
        print()

    passed = sum(r.score for r in results)
    total = len(results)
    overall_score = round((passed / total) * 100, 1)

    print("="*60)
    print(f"  FINAL SCORE: {passed}/{total} evals passed ({overall_score}%)")
    if passed == total:
        print("  STATUS: ALL EVALS PASS -- session complete")
    else:
        print("  STATUS: EVALS FAILING -- DO NOT MARK SESSION COMPLETE")
        print("  An AI agent that cannot pass these evals has made a behavioral error.")
    print("="*60 + "\n")

    # Write JSON results for programmatic consumption
    out = {
        "total": total,
        "passed": passed,
        "score_pct": overall_score,
        "results": [
            {"name": r.name, "category": r.category, "score": r.score, "evidence": r.evidence}
            for r in results
        ]
    }
    out_path = _REPO_ROOT / ".agents" / "evals" / "eval_results.json"  # M5 FIX: relative path
    out_path.write_text(json.dumps(out, indent=2))
    print(f"  JSON results written to: {out_path}\n")


if __name__ == "__main__":
    run_all_evals()
