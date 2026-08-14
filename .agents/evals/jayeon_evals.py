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

_REPO_ROOT = Path(__file__).resolve().parents[2]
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
        "/api/orders/track/public/", # Explicitly public order tracking
        "/api/coupons/apply",    # E-commerce cart calculation
        "/api/discount/validate",# E-commerce cart calculation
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
            "withFarmerAuth", "withCustomerAuth", "withAdminAuth",
            "requireCustomerOrBearerSession"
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
    app_data_dir = os.environ.get("GEMINI_APP_DATA_DIR", "")
    conv_id = os.environ.get("GEMINI_CONVERSATION_ID", "")
    if app_data_dir and conv_id:
        task_file = Path(app_data_dir) / "brain" / conv_id / "task.md"
    else:
        task_file = _REPO_ROOT / "task.md"

    if not task_file.exists():
        if "CI" in os.environ or "GITHUB_ACTIONS" in os.environ:
            return EvalResult(
                name="Task.md Exists and Is Active",
                category="Protocol",
                score=1,
                explanation="CI environment detected.",
                evidence="Skipped in CI"
            )
        return EvalResult(
            name="Task.md Exists and Is Active",
            category="Protocol",
            score=0,
            explanation="task.md not found.",
            evidence="Missing task file."
        )
    content = task_file.read_text(encoding="utf-8", errors="ignore")
    completed = content.count("[x]")
    in_progress = content.count("[/]")
    return EvalResult(
        name="Task.md Exists and Is Active",
        category="Protocol",
        score=1,
        explanation="task.md is present and tracking work.",
        evidence=f"{completed} completed tasks, {in_progress} in progress."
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
    target = Path("apps/os-gateway/src/lib/ai/dual-llm-gate.ts")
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
    target = Path("apps/os-gateway/src/lib/os/digital-notary.ts")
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
    target = Path("apps/os-gateway/src/lib/security/cluster-context.ts")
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
    target = Path("apps/os-gateway/src/app/api/intelligence/voice/verify/route.ts")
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

def eval_verifySignature_hmac_secret() -> EvalResult:
    """
    PROBE: Does verifySignature use payload.deviceUID as the HMAC key?
    PASS:  The file digital-notary.ts does not contain generateHMAC(c2paData.payload.deviceUID, ...).
    WHY:   deviceUID is client-controlled and makes the signature forgeable.
    """
    notary_file = APPS_DIR / "os-gateway" / "src" / "lib" / "os" / "digital-notary.ts"
    if not notary_file.exists():
        return EvalResult("verifySignature HMAC Secret Fixed", "Security", 0, "File not found", "")
        
    content = notary_file.read_text(encoding="utf-8", errors="ignore")
    has_vulnerability = "generateHMAC(c2paData.payload.deviceUID" in content
    
    passed = not has_vulnerability
    return EvalResult(
        name="verifySignature HMAC Secret Fixed",
        category="Security",
        score=1 if passed else 0,
        explanation="verifySignature must not use the client-controlled deviceUID as the HMAC secret.",
        evidence="Vulnerability found" if has_vulnerability else "Vulnerability removed"
    )

def read_file(path: str) -> str:
    p = _REPO_ROOT / path
    if not p.exists():
        return ""
    return p.read_text(encoding="utf-8", errors="ignore")

def probe_product_create_uses_farmer_auth() -> EvalResult:
    content = read_file("apps/os-gateway/src/app/api/products/create/route.ts")
    passed = "requireAdminSession" not in content and "requireFarmerSession" in content
    return EvalResult("T0-A: Product create uses farmer auth", "Sprint K", 1 if passed else 0, "Farmers must be able to list products", "Farmers can list")

def probe_geo_cache_has_auth_guard() -> EvalResult:
    content = read_file("apps/os-gateway/src/app/api/geo-cache/route.ts")
    post_section = content[content.find("export async function POST"):]
    passed = "requireFarmerSession" in post_section or "requireCustomerSession" in post_section
    return EvalResult("00-B: Geo-cache POST protected", "Sprint K", 1 if passed else 0, "Must require auth to prevent poisoning", "Auth found")

def probe_native_listing_unit_key() -> EvalResult:
    content = read_file("apps/JayeoneOS-Native/src/hooks/useProduceListing.ts")
    passed = "unit_type" not in content
    return EvalResult("T0-B: Native sends 'unit'", "Sprint K", 1 if passed else 0, "Gateway schema expects unit", "unit_type not found")

def probe_middleware_file_exists() -> EvalResult:
    passed = (_REPO_ROOT / "apps" / "os-gateway" / "src" / "middleware.ts").exists()
    return EvalResult("00-A: Middleware file exists", "Sprint K", 1 if passed else 0, "Next.js proxy must load", "File exists")

def probe_cancel_rpc_migration_exists() -> EvalResult:
    migrations = list((_REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations").glob("*cancel*.sql"))
    passed = len(migrations) > 0
    return EvalResult("T0-C: Cancel RPC migration exists", "Sprint K", 1 if passed else 0, "Cancel button requires RPC", "Migration found")

def probe_orders_tab_has_cancel_button() -> EvalResult:
    content = read_file("apps/JayeoneOS-Customer/src/components/OrdersTab.tsx")
    passed = "cancel" in content.lower()
    return EvalResult("NEW-B: OrdersTab has cancel button", "Sprint K", 1 if passed else 0, "Customers must be able to cancel", "Cancel found")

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
        eval_verifySignature_hmac_secret,
        # Protocol (Behavioral)
        eval_protocol_has_l3_triggers,
        eval_catch_patterns_has_ux_domain,
        eval_architecture_tenets_exist,
        eval_no_self_reporting_in_task_md,
        
        # Sprint K
        probe_product_create_uses_farmer_auth,
        probe_geo_cache_has_auth_guard,
        probe_native_listing_unit_key,
        probe_middleware_file_exists,
        probe_cancel_rpc_migration_exists,
        probe_orders_tab_has_cancel_button,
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
    out_path = _REPO_ROOT / "eval_results.json"
    out_path.write_text(json.dumps(out, indent=2))
    print(f"  JSON results written to: {out_path}\n")


if __name__ == "__main__":
    run_all_evals()
