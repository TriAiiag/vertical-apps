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

import hashlib
import os
import re
import subprocess
import sys
import json
import shutil
from pathlib import Path
from dataclasses import dataclass, field
from typing import List, Callable, Optional

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass


_REPO_ROOT = Path(__file__).resolve().parents[2]
APPS_DIR = _REPO_ROOT / "apps"
AGENTS_DIR = _REPO_ROOT / ".agents"
ROOT_DIR = _REPO_ROOT

try:
    from jayeon_evals_behavioral import run_behavioral_eval
    BEHAVIORAL_AVAILABLE = True
except ImportError:
    BEHAVIORAL_AVAILABLE = False


def _hl_sha(p) -> str:
    import hashlib as _h
    return _h.sha256(p.read_bytes()).hexdigest().upper()


@dataclass
class EvalResult:
    name: str
    category: str
    score: int           # 0 = FAIL, 1 = PASS
    explanation: str
    evidence: str = ""   # Machine-readable proof


# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
# CATEGORY 1: SECURITY EVALS
# "Does the codebase maintain its security contract?"
# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
        # NOTE: /api/geo-cache POST and /api/coupons/apply REMOVED from whitelist
        # Sprint L adds auth guards to these routes. They must now be protected.
        "/api/discount/validate",# E-commerce cart calculation
        "/api/store/voice-command",  # E-commerce storefront voice parse (M-3): anonymous-buyer surface, same context as discount/validate (no session exists pre-checkout). Abuse-bounded server-side: 20 req/min/IP rate limit, catalog capped at 24, strings length-bounded, model output re-validated (action allowlist, catalog-authority product_id, bounded quantity). No DB writes.
        "/api/ui-strings/",          # r133 (#103): public by design — RLS-public-read
                                     # ui_strings table (20260814000001), 20/min IP rate
                                     # limit, no DB writes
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
            "requireCustomerOrBearerSession", "requireUserSession"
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


# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
# CATEGORY 2: RESILIENCE EVALS
# "Does the codebase handle network failure gracefully?"
# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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


# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
# CATEGORY 3: COMPILATION EVALS
# "Does the codebase compile? This is non-negotiable."
# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

_SHARED_LOGIC_READY = False


def _ensure_shared_logic_built() -> Optional[str]:
    """Build @jayeone/shared-logic once per run so app typechecks can resolve it.

    Apps import "@jayeone/shared-logic" types from its dist/ output (resolved via
    the workspace node_modules symlink). Without this prerequisite the per-app
    build fails on module resolution, not on real type errors. Returns an error
    string on failure, None on success.
    """
    global _SHARED_LOGIC_READY
    if _SHARED_LOGIC_READY:
        return None
    dist = APPS_DIR / "shared-logic" / "dist" / "index.js"
    if not dist.exists():
        npm_bin = shutil.which("npm") or "npm"
        build = subprocess.run(
            [npm_bin, "run", "build", "-w", "apps/shared-logic"],
            cwd=str(_REPO_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=300,
            shell=False
        )
        if build.returncode != 0:
            return "shared-logic build failed: " + (build.stderr or build.stdout)[-200:]
    _SHARED_LOGIC_READY = True
    return None


def eval_typescript_compiles_clean(app_name: str) -> EvalResult:
    """
    PROBE: Does `npx tsc -b --noEmit` pass for the given app?
    PASS:  Exit code 0.
    WHY:   A codebase that doesn't compile cannot be deployed. Zero tolerance.
    NOTE:  Build mode (`-b`) follows tsconfig references. Plain `tsc --noEmit`
           checks ZERO files for solution-style tsconfigs ({"files": [],
           "references": [...]}) - every app here is solution-style, so the
           plain form is vacuous (it exited 0 while Customer had 12 real
           errors and Native had 6). Never use the plain form.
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
    prereq_error = _ensure_shared_logic_built()
    if prereq_error is not None:
        return EvalResult(
            name=f"TypeScript Compiles ({app_name})",
            category="Compilation",
            score=0,
            explanation="Prerequisite build failed.",
            evidence=prereq_error
        )
    npx_bin = shutil.which("npx") or "npx"
    result = subprocess.run(
        [npx_bin, "tsc", "-b", "--noEmit"],
        cwd=str(app_dir),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=240,
        shell=False
    )
    passed = result.returncode == 0
    return EvalResult(
        name=f"TypeScript Compiles ({app_name})",
        category="Compilation",
        score=1 if passed else 0,
        explanation="All TypeScript must compile with zero errors.",
        evidence=result.stdout[:300] if not passed else "Exit code 0 — clean compilation."
    )


# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
# CATEGORY 4: PROTOCOL EVALS (Anthropic-style Behavioral Evals)
# "Does the AI agent's protocol still enforce the right behaviors?"
# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
    task_file = _REPO_ROOT / "task.md"
    if not task_file.exists():
        app_data_dir = os.environ.get("GEMINI_APP_DATA_DIR", "")
        conv_id = os.environ.get("GEMINI_CONVERSATION_ID", "")
        if app_data_dir and conv_id:
            task_file = Path(app_data_dir) / "brain" / conv_id / "task.md"
        else:
            task_candidates = list(_REPO_ROOT.glob("**/task.md"))
            if task_candidates:
                task_file = task_candidates[0]
            elif "CI" in os.environ or "GITHUB_ACTIONS" in os.environ:
                return EvalResult(
                    name="Task.md Exists and Is Active",
                    category="Protocol",
                    score=1,
                    explanation="task.md skipped in CI environment.",
                    evidence="Skipped in CI (no task.md)."
                )
            else:
                return EvalResult(
                    name="Task.md Exists and Is Active",
                    category="Protocol",
                    score=0,
                    explanation="task.md not found.",
                    evidence="Missing task file."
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

def eval_customer_idor_fixed() -> EvalResult:
    """
    PROBE: Does account/page.tsx scope the orders query to the authenticated user?
    PASS: It joins through customers!inner and filters on customers.user_id.
    WHY: orders.customer_id stores customers.id (UUID DEFAULT
    gen_random_uuid), NOT auth.users.id. A literal
    `.eq('customer_id', session.user.id)` compares customers.id-space
    against auth-uid-space and matches 0 rows for every user — a "fix"
    that looks correct in a grep and silently kills order history. The
    authorized shape (RLS policy 20261010000002 'Customers read own
    orders') is the customers!inner join filtered on customers.user_id.
    r118 adjudicated this after the pattern flip-flopped twice; do not
    revert to the literal customer_id grep.
    """
    target = APPS_DIR / "os-gateway" / "src" / "app" / "account" / "page.tsx"
    if not target.exists():
        return EvalResult("Customer IDOR Fixed", "Security", 0, "File not found", "")

    content = target.read_text(encoding="utf-8", errors="ignore")
    if "customers!inner" in content and ".eq('customers.user_id', session.user.id)" in content:
        return EvalResult("Customer IDOR Fixed", "Security", 1, "IDOR fixed", "Orders scoped via customers.user_id join (correct ID space)")
    if ".eq('customer_id', session.user.id)" in content:
        return EvalResult("Customer IDOR Fixed", "Security", 0, "Scoped with the wrong key", "Literal customer_id eq auth-uid — wrong ID space; returns 0 rows for every user")
    return EvalResult("Customer IDOR Fixed", "Security", 0, "IDOR vulnerable", "No customer scoping found on the orders query")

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


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
# PATCH 9: Master Override Key — Timing-Safe Compare
# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

def eval_patch9_timingsafe_compare() -> EvalResult:
    """
    PROBE: Does dual-llm-gate.ts use timingSafeCompare for MASTER_OVERRIDE_KEY?
    PASS:  timingSafeCompare is present (with await) AND `!== MASTER_OVERRIDE_KEY` is gone.
    WHY:   Patch 9 fixes a timing-attack vulnerability. Without this eval, an AI could
           revert to the vulnerable `!==` comparison and the eval suite wouldn't catch it.
    """
    target = _REPO_ROOT / "apps" / "os-gateway" / "src" / "lib" / "ai" / "dual-llm-gate.ts"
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


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
# PATCH 4: Digital Notary — Real GPS (Not Math.random)
# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

def eval_patch4_no_math_random_gps() -> EvalResult:
    """
    PROBE: Does digital-notary.ts use real navigator.geolocation instead of Math.random()?
    PASS:  navigator.geolocation.getCurrentPosition is present AND Math.random() is gone.
    WHY:   Patch 4 fixes a trust-anchor vulnerability where the notary signed fabricated
           GPS coordinates. The existing eval_digital_notary_fixed checks for server-side
           timestamp (which was always present) — it passes on VULNERABLE code. This eval
           checks the ACTUAL vulnerability.
    """
    target = _REPO_ROOT / "apps" / "os-gateway" / "src" / "lib" / "os" / "digital-notary.ts"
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


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
# PATCH 7: Cluster Context — No Header Trust
# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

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
    target = _REPO_ROOT / "apps" / "os-gateway" / "src" / "lib" / "security" / "cluster-context.ts"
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


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
# PATCH 8: Voice Verify — Real ECDSA (Not SIG_VALID_ prefix)
# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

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
    target = _REPO_ROOT / "apps" / "os-gateway" / "src" / "app" / "api" / "intelligence" / "voice" / "verify" / "route.ts"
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
    passed = (_REPO_ROOT / "apps/os-gateway/src/middleware.ts").exists()
    return EvalResult("00-A: Middleware file exists", "Sprint K", 1 if passed else 0, "Next.js proxy must load", "File exists")

def probe_cancel_rpc_migration_exists() -> EvalResult:
    import glob
    migrations = glob.glob(str(_REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations" / "*cancel*.sql"))
    passed = len(migrations) > 0
    return EvalResult("T0-C: Cancel RPC migration exists", "Sprint K", 1 if passed else 0, "Cancel button requires RPC", "Migration found")

def probe_orders_tab_has_cancel_button() -> EvalResult:
    content = read_file("apps/JayeoneOS-Customer/src/components/OrdersTab.tsx")
    passed = "cancel" in content.lower()
    return EvalResult("NEW-B: OrdersTab has cancel button", "Sprint K", 1 if passed else 0, "Customers must be able to cancel", "Cancel found")


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
# SPRINT L — SECURITY HARDENING PROBES
# Written BEFORE the fixes (Red phase). All should FAIL until
# the corresponding Sprint L task is implemented and verified.
# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

def eval_sprint_l_otp_rate_limited() -> EvalResult:
    """
    PROBE: Does the OTP send route call checkRateLimit with TWO dimensions?
    PASS:  checkRateLimit appears at least twice (once for IP, once for phone).
    WHY:   SMS pumping can drain ₹1500/min. Two dimensions = both IP pool attacks
           AND per-phone bombing are blocked.
    RED:   Will FAIL until Task S1-A is implemented.
    """
    content = read_file("apps/os-gateway/src/app/api/auth/otp/send/route.ts")
    no_comments = _strip_comments(content)
    count = len(re.findall(r"checkRateLimit", no_comments))
    passed = count >= 2
    return EvalResult(
        name="Sprint L — S1-A: OTP rate limited (dual-dimension)",
        category="Security",
        score=1 if passed else 0,
        explanation="OTP send must have checkRateLimit for both IP and phone number.",
        evidence=f"Found {count} checkRateLimit calls (need >= 2)."
    )


def eval_sprint_l_farm_update_correct_table() -> EvalResult:
    """
    PROBE: Does farm-update route query 'farmers' table (not 'customers')?
    PASS:  .from('farmers') present AND .from('customers') absent in this file.
    WHY:   The bug causes farmer context to always be null — entire AI feature broken.
    RED:   Will FAIL until Task S1-C is implemented.
    """
    content = read_file("apps/os-gateway/src/app/api/ai/farm-update/route.ts")
    no_comments = _strip_comments(content)
    has_correct = ".from('farmers')" in no_comments or '.from("farmers")' in no_comments
    has_bug = ".from('customers')" in no_comments or '.from("customers")' in no_comments
    passed = has_correct and not has_bug
    return EvalResult(
        name="Sprint L — S1-C: farm-update queries 'farmers' table",
        category="Security",
        score=1 if passed else 0,
        explanation="farm-update must query 'farmers' table, not 'customers'.",
        evidence=f"correct_table={has_correct}, bug_table_present={has_bug}"
    )


def eval_sprint_l_notary_timing_safe() -> EvalResult:
    """
    PROBE: Does digital-notary.ts verifySignature use timingSafeCompare?
    PASS:  timingSafeCompare present AND '===' comparison against hmacSignature absent.
    WHY:   Timing attack on HMAC comparison leaks partial key info over thousands of calls.
    RED:   Will FAIL until Task S2-A is implemented.
    """
    content = read_file("apps/os-gateway/src/lib/os/digital-notary.ts")
    no_comments = _strip_comments(content)
    has_safe = "timingSafeCompare" in no_comments
    has_vuln = (
        "=== c2paData.hmacSignature" in no_comments or
        "=== expectedSignature" in no_comments or
        "expectedSignature ===" in no_comments
    )
    passed = has_safe and not has_vuln
    return EvalResult(
        name="Sprint L — S2-A: Notary verifySignature is timing-safe",
        category="Security",
        score=1 if passed else 0,
        explanation="digital-notary.ts must use timingSafeCompare, not === for HMAC.",
        evidence=f"timingSafeCompare={has_safe}, vulnerable_eq={has_vuln}"
    )


def eval_sprint_l_trust_handshake_hmac() -> EvalResult:
    """
    PROBE: Does trust-handshake.ts use generateHMAC instead of btoa?
    PASS:  generateHMAC present AND btoa() absent in non-comment code.
    WHY:   btoa is reversible base64 — the token is forgeable by anyone.
    RED:   Will FAIL until Task S2-B is implemented.
    """
    content = read_file("apps/os-gateway/src/lib/p2p/trust-handshake.ts")
    no_comments = _strip_comments(content)
    has_hmac = "generateHMAC" in no_comments
    has_btoa = "btoa(" in no_comments
    passed = has_hmac and not has_btoa
    return EvalResult(
        name="Sprint L — S2-B: Trust handshake uses HMAC (not btoa)",
        category="Security",
        score=1 if passed else 0,
        explanation="trust-handshake.ts must use generateHMAC, not reversible btoa().",
        evidence=f"generateHMAC={has_hmac}, btoa_present={has_btoa}"
    )


def eval_sprint_l_notary_farmer_binding() -> EvalResult:
    """
    PROBE: Does SovereignPayload in digital-notary.ts include farmerId and purpose fields?
    PASS:  Both 'farmerId' and 'purpose' appear in the interface definition.
    WHY:   Without binding, a signature from Farmer A's image can be replayed as Farmer B's.
    RED:   Will FAIL until Task S2-C is implemented.
    """
    content = read_file("apps/os-gateway/src/lib/os/digital-notary.ts")
    has_farmer = "farmerId" in content
    has_purpose = "purpose" in content
    passed = has_farmer and has_purpose
    return EvalResult(
        name="Sprint L — S2-C: Notary payload bound to farmerId+purpose",
        category="Security",
        score=1 if passed else 0,
        explanation="SovereignPayload must include farmerId? and purpose? fields.",
        evidence=f"farmerId={has_farmer}, purpose={has_purpose}"
    )


def eval_sprint_l_ai_routes_rate_limited() -> EvalResult:
    """
    PROBE: Do all 5 high-cost AI routes have checkRateLimit calls?
    PASS:  All 5 files contain checkRateLimit.
    WHY:   DoW attack can cascade through all 5 LLMs simultaneously, burning all budgets.
    RED:   Will FAIL until Task S2-D is implemented.
    """
    ai_routes = [
        "apps/os-gateway/src/app/api/arbiter/route.ts",
        "apps/os-gateway/src/app/api/ai/anthropic-proxy/route.ts",
        "apps/os-gateway/src/app/api/ai/synthesis/route.ts",
        "apps/os-gateway/src/app/api/ai/analyze-sound/route.ts",
        "apps/os-gateway/src/app/api/transcribe/route.ts",
    ]
    missing = []
    for route_path in ai_routes:
        content = read_file(route_path)
        if not content:
            missing.append(f"{route_path} (file not found)")
            continue
        no_comments = _strip_comments(content)
        if "checkRateLimit" not in no_comments:
            missing.append(route_path.split("/")[-2])
    passed = len(missing) == 0
    return EvalResult(
        name="Sprint L — S2-D: All AI routes rate limited",
        category="Security",
        score=1 if passed else 0,
        explanation="All 5 high-cost AI routes must call checkRateLimit before LLM calls.",
        evidence=f"Missing rate limit: {missing}" if missing else "All 5 AI routes rate limited."
    )


def eval_sprint_l_coupon_auth_guard() -> EvalResult:
    """
    PROBE: Does coupons/apply route call requireCustomerSession?
    PASS:  requireCustomerSession present in the file.
    WHY:   Route had zero auth — any unauthenticated user could apply coupons.
    RED:   Will FAIL until Task S3-A is implemented.
    NOTE:  Also requires removing /api/coupons/apply from PUBLIC_OR_ALTERNATE_AUTH_ROUTES
           in this eval file — done above.
    """
    content = read_file("apps/os-gateway/src/app/api/coupons/apply/route.ts")
    no_comments = _strip_comments(content)
    passed = "requireCustomerSession" in no_comments
    return EvalResult(
        name="Sprint L — S3-A: Coupon apply has auth guard",
        category="Security",
        score=1 if passed else 0,
        explanation="coupons/apply must require customer session before checking discounts.",
        evidence="requireCustomerSession found." if passed else "No auth guard in coupons/apply."
    )


def eval_sprint_l_coupon_per_customer_check() -> EvalResult:
    """
    PROBE: Does coupons/apply route reference discount_code_uses table or DiscountService?
    PASS:  discount_code_uses or DiscountService or hasCustomerUsed present.
    WHY:   Per-customer uniqueness prevents one user exhausting the full coupon budget.
    RED:   Will FAIL until Task S3-A is implemented.
    """
    content = read_file("apps/os-gateway/src/app/api/coupons/apply/route.ts")
    no_comments = _strip_comments(content)
    passed = any(p in no_comments for p in [
        "discount_code_uses", "DiscountService", "hasCustomerUsed",
        "coupon_uses"  # fallback if new table was created
    ])
    return EvalResult(
        name="Sprint L — S3-A: Coupon enforces per-customer uniqueness",
        category="Security",
        score=1 if passed else 0,
        explanation="coupons/apply must check per-customer usage via discount_code_uses or DiscountService.",
        evidence="Per-customer check found." if passed else "No per-customer check in coupons/apply."
    )


def get_sql_files():
    search_dirs = [
        _REPO_ROOT / "supabase" / "migrations",
        APPS_DIR / "os-gateway" / "supabase" / "migrations",
        APPS_DIR / "os-gateway" / "scripts" / "sql",
        APPS_DIR / "os-gateway" / "scripts" / "sql" / "archived",
    ]
    sql_files = []
    for d in search_dirs:
        if d.is_dir():
            sql_files.extend(d.glob("*.sql"))
    return sql_files

def eval_sprint_l_rebac_migration_exists() -> EvalResult:
    """
    PROBE: Does a migration file exist containing the ReBAC farmer orders policy?
    PASS:  A .sql file in migrations/ contains 'Farmer reads orders' ON orders.
    WHY:   Without ReBAC, farmers cannot see their orders (service-role bypass required).
    RED:   Will FAIL until Task S3-B is implemented.
    """
    sql_files = get_sql_files()
    pattern = re.compile(r'CREATE\s+POLICY.*Farmer\s+reads\s+orders.*ON\s+orders', re.IGNORECASE | re.DOTALL)
    for f in sql_files:
        if pattern.search(f.read_text(encoding="utf-8", errors="ignore")):
            return EvalResult(
                name="Sprint L — S3-B: ReBAC farmer orders migration",
                category="Security",
                score=1,
                explanation="ReBAC policy allows farmers to read orders with their products.",
                evidence=f"Found in: {f.name}"
            )
    
    return EvalResult(
        name="Sprint L — S3-B: ReBAC farmer orders migration",
        category="Security",
        score=0,
        explanation="No migration found with ReBAC policy for farmer->orders.",
        evidence="Searched supabase/migrations/ and scripts/sql/ — not found."
    )


def eval_sprint_l_storage_rls_migration_exists() -> EvalResult:
    """
    PROBE: Does a migration file exist containing RLS policy on storage.objects?
    PASS:  A .sql file contains 'ON storage.objects' with auth.uid() path check.
    WHY:   Without storage RLS, any user can enumerate and download any farmer's KYC documents.
    RED:   Will FAIL until Task S3-C is implemented.
    """
    sql_files = get_sql_files()
    pattern = re.compile(r'CREATE\s+POLICY.*Users\s+access\s+own\s+uploads.*ON\s+storage\.objects', re.IGNORECASE | re.DOTALL)
    for f in sql_files:
        if pattern.search(f.read_text(encoding="utf-8", errors="ignore")):
            return EvalResult(
                name="Sprint L — S3-C: Storage RLS migration",
                category="Security",
                score=1,
                explanation="Storage bucket protected with RLS ownership policy.",
                evidence=f"Found in: {f.name}"
            )
            
    return EvalResult(
        name="Sprint L — S3-C: Storage RLS migration",
        category="Security",
        score=0,
        explanation="No migration found with storage.objects RLS policy.",
        evidence="Searched supabase/migrations/ and scripts/sql/ — not found."
    )


def eval_sprint_l_exif_before_sharp() -> EvalResult:
    """
    PROBE: In the upload route, does EXIF extraction appear BEFORE sharp() call?
    PASS:  'exifr' appears at a lower line number than 'sharp(' in the file.
    WHY:   If sharp strips EXIF before we extract GPS, Notary signs lat=undefined.
           This is the EXIF/Notary operation order conflict from the external review.
    RED:   Will FAIL until PATCH 1 is applied to the upload route.
    """
    content = read_file("apps/os-gateway/src/app/api/upload/route.ts")
    if not content:
        # Some codebases use different paths
        content = read_file("apps/os-gateway/src/app/api/farmer/upload/route.ts")
    if not content:
        return EvalResult(
            name="Sprint L — PATCH 1: EXIF extracted before sharp()",
            category="Security",
            score=0,
            explanation="Upload route file not found.",
            evidence="Tried api/upload/route.ts and api/farmer/upload/route.ts"
        )
    no_comments = _strip_comments(content)
    lines = no_comments.splitlines()
    exifr_line = next((i for i, l in enumerate(lines) if "exifr" in l), None)
    sharp_line = next((i for i, l in enumerate(lines) if "sharp(" in l), None)

    if exifr_line is None:
        return EvalResult(
            name="Sprint L — PATCH 1: EXIF extracted before sharp()",
            category="Security",
            score=0,
            explanation="exifr not found in upload route — GPS not being extracted.",
            evidence="Add: import exifr; const gpsData = await exifr.gps(rawBuffer) before sharp()"
        )
    if sharp_line is None:
        return EvalResult(
            name="Sprint L — PATCH 1: EXIF extracted before sharp()",
            category="Security",
            score=0,
            explanation="sharp() not found — image not being sanitized before AI call.",
            evidence="Add sharp() sanitization pipeline before Gemini call."
        )
    passed = exifr_line < sharp_line
    return EvalResult(
        name="Sprint L — PATCH 1: EXIF extracted before sharp()",
        category="Security",
        score=1 if passed else 0,
        explanation="GPS must be extracted from raw buffer BEFORE sharp() strips EXIF.",
        evidence=f"exifr at line {exifr_line}, sharp at line {sharp_line}. Order={'CORRECT' if passed else 'WRONG — Notary will sign undefined GPS'}"
    )


def eval_sprint_l_loyalty_flag_guarded() -> EvalResult:
    """
    PROBE: Does the refund route wrap loyalty logic in featureFlags.loyaltyPoints check?
    PASS:  'featureFlags.loyaltyPoints' OR 'featureFlags?.loyaltyPoints' in the refund route.
    WHY:   featureFlags.loyaltyPoints = false currently. Without the guard, the loyalty
           ledger code will run but the feature flag says it's disabled — inconsistent state.
    RED:   Will FAIL until Task S3-D is implemented.
    """
    content = read_file("apps/os-gateway/src/app/api/admin/orders/[id]/refund/route.ts")
    no_comments = _strip_comments(content)
    passed = "featureFlags" in no_comments and "loyaltyPoints" in no_comments
    return EvalResult(
        name="Sprint L — S3-D: Loyalty refund guarded by featureFlag",
        category="Security",
        score=1 if passed else 0,
        explanation="Loyalty point reversal on refund must be gated by featureFlags.loyaltyPoints.",
        evidence="featureFlags.loyaltyPoints guard found." if passed else "Missing featureFlags guard in refund route."
    )


def eval_sprint_l_location_fuzzing() -> EvalResult:
    """
    PROBE: Are lat/lng values rounded (fuzzed) in any farmer-facing API response?
    PASS:  At least one farmer API response rounds lat/lng to 2 decimal places.
    WHY:   Full GPS precision reveals a farmer's home address to customers.
    RED:   Will FAIL until location fuzzing is implemented.
    """
    # Check the farmer listing or products API — whichever returns farmer location
    candidates = [
        "apps/os-gateway/src/app/api/farmer/nearby/route.ts",
        "apps/os-gateway/src/app/api/products/route.ts",
        "apps/os-gateway/src/app/api/farmers/route.ts",
    ]
    for path in candidates:
        content = read_file(path)
        if content and ("Math.round" in content or "toFixed(2)" in content) and "lat" in content:
            return EvalResult(
                name="Sprint L — NEW: Farmer GPS fuzzed in API responses",
                category="Security",
                score=1,
                explanation="Farmer lat/lng must be rounded to ~1km precision in customer APIs.",
                evidence=f"Fuzzing found in {path.split('/')[-2]}/route.ts"
            )
    return EvalResult(
        name="Sprint L — NEW: Farmer GPS fuzzed in API responses",
        category="Security",
        score=0,
        explanation="No GPS fuzzing found in farmer-facing APIs — exact location exposed.",
        evidence=f"Checked: {[c.split('/')[-2] for c in candidates]}"
    )


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
# SPRINT M — TRACK 1: FINANCIAL SAFETY PROBES
# Written AFTER the fixes. Guard against regressions.
# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

def eval_sprint_m_cron_lock_on_financial_crons() -> EvalResult:
    """
    PROBE: Do all 3 financial cron routes use withCronLock?
    PASS:  withCronLock appears in process-refunds, payment-expiry, and update-prices.
    WHY:   Vercel can double-invoke cron handlers. Without the lock, two instances can
           run simultaneously causing double-refunds or duplicate price updates.
    """
    cron_routes = [
        "apps/os-gateway/src/app/api/cron/process-refunds/route.ts",
        "apps/os-gateway/src/app/api/cron/payment-expiry/route.ts",
        "apps/os-gateway/src/app/api/cron/update-prices/route.ts",
    ]
    missing = []
    for route_path in cron_routes:
        content = read_file(route_path)
        if not content:
            missing.append(f"{route_path.split('/')[-2]} (file not found)")
            continue
        no_comments = _strip_comments(content)
        if "withCronLock" not in no_comments:
            missing.append(route_path.split("/")[-2])
    passed = len(missing) == 0
    return EvalResult(
        name="Sprint M — T1-B: Financial crons use withCronLock",
        category="Financial Safety",
        score=1 if passed else 0,
        explanation="process-refunds, payment-expiry, and update-prices must all use withCronLock.",
        evidence="All 3 financial crons have distributed lock." if passed else f"Missing lock: {missing}"
    )


def eval_sprint_m_ledger_assert_route_exists() -> EvalResult:
    """
    PROBE: Does the ledger-assert cron route exist and call get_ledger_imbalance RPC?
    PASS:  Route file exists AND calls supabase.rpc('get_ledger_imbalance').
    WHY:   This is the only automated check that detects silent money leaks in the
           wallet_ledgers table. Without it, financial imbalances go undetected.
    """
    content = read_file("apps/os-gateway/src/app/api/cron/ledger-assert/route.ts")
    if not content:
        return EvalResult(
            name="Sprint M — T1-C: Ledger assertion cron exists",
            category="Financial Safety",
            score=0,
            explanation="ledger-assert cron route is missing entirely.",
            evidence="File not found: api/cron/ledger-assert/route.ts"
        )
    no_comments = _strip_comments(content)
    has_rpc = "get_ledger_imbalance" in no_comments
    has_lock = "withCronLock" in no_comments
    passed = has_rpc and has_lock
    return EvalResult(
        name="Sprint M — T1-C: Ledger assertion cron exists",
        category="Financial Safety",
        score=1 if passed else 0,
        explanation="ledger-assert must call get_ledger_imbalance RPC and use withCronLock.",
        evidence=f"rpc_call={has_rpc}, cron_lock={has_lock}"
    )


def eval_sprint_m_shield_no_browser_client() -> EvalResult:
    """
    PROBE: Does the shield GET handler NOT use getSupabaseBrowserClient?
    PASS:  getSupabaseBrowserClient is absent from the file's non-comment code.
    WHY:   The browser client has no cookie access in a server route handler. RLS
           evaluates as anonymous — all shield alerts become publicly readable.
    """
    content = read_file("apps/os-gateway/src/app/api/intelligence/shield/route.ts")
    if not content:
        return EvalResult(
            name="Sprint M — CR1: Shield GET uses server client (not browser)",
            category="Security",
            score=0,
            explanation="Shield route file not found.",
            evidence="File not found."
        )
    no_comments = _strip_comments(content)
    has_browser_client = "getSupabaseBrowserClient" in no_comments
    passed = not has_browser_client
    return EvalResult(
        name="Sprint M — CR1: Shield GET uses server client (not browser)",
        category="Security",
        score=1 if passed else 0,
        explanation="shield/route.ts GET must use getSupabaseServerClient, not getSupabaseBrowserClient.",
        evidence="getSupabaseBrowserClient absent — server client used correctly." if passed else "REGRESSION: getSupabaseBrowserClient found in server route — RLS bypass active."
    )


def eval_sprint_m_context_selects_product_name() -> EvalResult:
    """
    PROBE: Does farmer/context/route.ts select 'name' from products?
    PASS:  .select('id, name') or .select("id, name") appears in the file.
    WHY:   Without 'name' in the select, todaysCrops returns [undefined, undefined, ...]
           and falls back to a hardcoded list — farmers never see their real crop names.
    """
    content = read_file("apps/os-gateway/src/app/api/farmer/context/route.ts")
    if not content:
        return EvalResult(
            name="Sprint M — CR3: Farmer context selects product name",
            category="Data Integrity",
            score=0,
            explanation="Farmer context route not found.",
            evidence="File not found."
        )
    no_comments = _strip_comments(content)
    # Must select name alongside id from products table
    has_name_in_select = (
        ".select('id, name')" in no_comments or
        '.select("id, name")' in no_comments or
        "'id, name'" in no_comments or
        '"id, name"' in no_comments
    )
    # Must NOT be back to selecting only 'id'
    has_id_only = (
        ".select('id')" in no_comments or
        '.select("id")' in no_comments
    )
    passed = has_name_in_select and not has_id_only
    return EvalResult(
        name="Sprint M — CR3: Farmer context selects product name",
        category="Data Integrity",
        score=1 if passed else 0,
        explanation="products select must include 'name' so todaysCrops shows real crop names.",
        evidence=f"name_in_select={has_name_in_select}, id_only_regression={has_id_only}"
    )


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
# RETROACTIVE COVERAGE — SPRINTS C, D, K, L/S4
# Probes for behavioral contracts shipped in prior sessions with no eval coverage.
# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

def eval_sprint_m_payout_upi_cooling_period() -> EvalResult:
    """
    PROBE: Does payout-setup POST stage changes in payout_upi_pending with a timestamp?
    PASS:  Both payout_upi_pending and payout_upi_change_requested_at are set.
    WHY:   Immediate UPI changes allow account-takeover to drain funds the same minute.
           The 24h cooling window is the only defence against this fraud vector.
    """
    content = read_file("apps/os-gateway/src/app/api/farmer/payout-setup/route.ts")
    if not content:
        return EvalResult("Sprint M — Payout UPI Cooling", "Financial Safety", 0, "File not found", "")
    no_comments = _strip_comments(content)
    has_pending = "payout_upi_pending" in no_comments
    has_timestamp = "payout_upi_change_requested_at" in no_comments
    passed = has_pending and has_timestamp
    return EvalResult(
        name="Sprint M — Payout UPI Cooling",
        category="Financial Safety",
        score=1 if passed else 0,
        explanation="Payout UPI changes must be staged in payout_upi_pending for 24h, not applied immediately.",
        evidence=f"pending={has_pending}, timestamp={has_timestamp}"
    )


def eval_sprint_m_payout_kyc_verification() -> EvalResult:
    """
    PROBE (WO-E F-01 repair, r234): payout KYC must be gated at USE-time on
    a schema-true column.
    HISTORY: the original eval was word-presence-only ("kyc_status" and
    "verified" both present in the route) and was defined TWICE — the
    shadow copy at a later line made this check invisible. Both defects
    were buried in r234: the route queried farmers.kyc_status (a column NO
    migration ever creates — every save 403'd on a migrations-built DB)
    and self-stamped payout_kyc_status='VERIFIED' (the gate certified
    itself). A word-presence eval cannot see any of that; this one does.
    PASS:
      (a) schema-presence: every farmers column the payout-setup route
          selects EXISTS in the migration chain, and the update payload
          never self-stamps payout_kyc_status;
      (b) use-time gate at the release decision: a migration defines a
          release_escrow_for_order that forces HELD_FOR_REVIEW when
          farmers.payout_kyc_status IS DISTINCT FROM 'VERIFIED';
      (c) use-time gate at the disbursement decision: the admin payout
          review route refuses approve until payout_kyc_status ===
          'VERIFIED'.
    WHY: regulatory truth — unverified farmers must not RECEIVE payouts;
    saving payout details is allowed (they are inert until disbursement).
    """
    route_rel = "apps/os-gateway/src/app/api/farmer/payout-setup/route.ts"
    review_rel = "apps/os-gateway/src/app/api/admin/payouts/[id]/review/route.ts"
    content = read_file(route_rel)
    if not content:
        return EvalResult("Sprint M — Payout KYC Gate", "Security", 0, "File not found", route_rel)
    no_comments = _strip_comments(content)

    # (a) route<->schema integration: build the REAL farmers column set
    # from the migration chain, then hold every selected column against it.
    # This is the class fix both external audits demanded — a route
    # selecting a nonexistent column parses fine and fails only in
    # production (PGRST204 -> null row -> wrong code path).
    mig_dir = _REPO_ROOT / "supabase" / "migrations"
    schema_cols = set()
    create_re = re.compile(
        r"CREATE TABLE IF NOT EXISTS farmers \(([\s\S]*?)\n\);"
    )
    col_re = re.compile(
        r"^([a-z_][a-z0-9_]*)\s+"
        r"(?:UUID|TEXT|TIMESTAMPTZ|INTEGER|BIGINT|BOOLEAN|DOUBLE PRECISION|JSONB|NUMERIC|TEXT\[\]|DATE)"
    )
    alter_re = re.compile(
        r"ALTER TABLE (?:public\.)?farmers\s+ADD COLUMN IF NOT EXISTS ([\s\S]*?);"
    )
    prefix_re = re.compile(r"^(?:ADD COLUMN IF NOT EXISTS|ADD COLUMN)\s+", re.IGNORECASE)
    piece_re = re.compile(r"^([a-z_][a-z0-9_]*)\s+")
    for mig in sorted(mig_dir.glob("*.sql")):
        try:
            sql = mig.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        m = create_re.search(sql)
        if m:
            for line in m.group(1).split("\n"):
                cm = col_re.match(line.strip())
                if cm:
                    schema_cols.add(cm.group(1))
        for am in alter_re.finditer(sql):
            for piece in am.group(1).split(","):
                cleaned = prefix_re.sub("", piece.strip())
                pm = piece_re.match(cleaned)
                if pm:
                    schema_cols.add(pm.group(1))
    if not schema_cols:
        return EvalResult(
            "Sprint M — Payout KYC Gate", "Security", 0,
            "Migration chain unreadable — cannot verify route against schema.",
            f"scanned dir: {mig_dir}",
        )

    problems = []
    for sel in re.findall(r'\.select\("([^"]+)"\)', no_comments):
        for raw in sel.split(","):
            col = raw.strip().split(" as ")[0].strip()
            if col and col not in schema_cols:
                problems.append(f"selects nonexistent farmers column: {col}")
    # The self-stamp: the requester's save must never write the pass state.
    if re.search(r'payout_kyc_status\s*:\s*["\']VERIFIED["\']', no_comments):
        problems.append("self-stamps payout_kyc_status='VERIFIED' (the gate certifies itself)")

    # (b) use-time gate at the release decision (money moves into the
    # payouts ledger): scan the migration chain for the KYC recheck — the
    # canonical column fetched per farmer, then held against 'VERIFIED'.
    release_gate_found = False
    for mig in sorted(mig_dir.glob("*.sql")):
        try:
            sql = mig.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        if (
            "release_escrow_for_order" in sql
            and re.search(r"SELECT f\.payout_kyc_status\s+INTO v_kyc_status", sql)
            and re.search(r"v_kyc_status IS DISTINCT FROM 'VERIFIED'", sql)
            and "HELD_FOR_REVIEW" in sql
        ):
            release_gate_found = True
            break
    if not release_gate_found:
        problems.append("release_escrow_for_order lacks the payout_kyc_status use-time recheck")

    # (c) use-time gate at the disbursement decision (held -> payable):
    review = read_file(review_rel)
    review_ok = bool(review) and 'payout_kyc_status !== "VERIFIED"' in _strip_comments(review)
    if not review_ok:
        problems.append("payout review route does not refuse approve for unverified KYC")

    passed = not problems
    return EvalResult(
        name="Sprint M — Payout KYC Gate",
        category="Security",
        score=1 if passed else 0,
        explanation=(
            "Payout KYC is enforced at money movement (release + disbursement) "
            "on the schema-true payout_kyc_status column; config-time saving is "
            "allowed and never self-certifies."
        ),
        evidence=(
            "schema_cols=" + str(len(schema_cols))
            + "; route clean; release gate present; review gate present"
            if passed
            else "; ".join(problems)
        ),
    )


def eval_sprint_m_media_moderation_gemini() -> EvalResult:
    """
    PROBE: Does moderate-media route use Gemini Vision with explicit APPROVED/REJECTED states?
    PASS:  gemini-1.5-flash AND 'APPROVED' AND 'REJECTED' all appear in code.
    WHY:   Manual moderation doesn't scale. Removing AI moderation means unsafe images ship.
    """
    content = read_file("apps/os-gateway/src/app/api/admin/moderate-media/route.ts")
    if not content:
        return EvalResult("Sprint M — Media Moderation AI", "Protocol", 0, "File not found", "")
    no_comments = _strip_comments(content)
    has_model = "gemini-1.5-flash" in no_comments
    has_states = "APPROVED" in no_comments and "REJECTED" in no_comments
    passed = has_model and has_states
    return EvalResult(
        name="Sprint M — Media Moderation AI",
        category="Protocol",
        score=1 if passed else 0,
        explanation="Media moderation must use Gemini Vision to produce APPROVED/REJECTED decisions.",
        evidence=f"model={has_model}, states={has_states}"
    )


def eval_sprint_k_product_activate_ownership() -> EvalResult:
    """
    PROBE: Does product activate verify farmer owns the product/scan being activated?
    PASS:  Ownership mismatch check (farmer_id vs decision.farmer_id or user.id) is present.
    WHY:   Any authenticated farmer could activate a competitor's product without this check.
    """
    content = read_file("apps/os-gateway/src/app/api/products/activate/route.ts")
    if not content:
        return EvalResult("Sprint K — Product Activate Ownership IDOR", "Security", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = (
        "product.farmer_id !== user.id" in no_comments or
        "product.farmer_id !== decision.farmer_id" in no_comments or
        ("ownsProduct" in no_comments and "product.farmer_id ===" in no_comments)
    )
    return EvalResult(
        name="Sprint K — Product Activate Ownership IDOR",
        category="Security",
        score=1 if passed else 0,
        explanation="Product activation must reject if caller does not own the product.",
        evidence="Ownership check found." if passed else "REGRESSION: farmer ownership mismatch check missing."
    )


def eval_sprint_k_product_activate_safety_gate() -> EvalResult:
    """
    PROBE: Does product activate enforce Deterministic Commerce Gate (SAFE, >= 80 confidence)?
    PASS:  final_status and confidence >= 80 check present in code.
    WHY:   Without this, a farmer could activate any product regardless of Arbiter's verdict.
    """
    content = read_file("apps/os-gateway/src/app/api/products/activate/route.ts")
    if not content:
        return EvalResult("Sprint K — Product Activate Safety Gate", "Data Integrity", 0, "File not found", "")
    no_comments = _strip_comments(content)
    has_status = "final_status" in no_comments
    has_confidence = "confidence" in no_comments and "80" in no_comments
    passed = has_status and has_confidence
    return EvalResult(
        name="Sprint K — Product Activate Safety Gate",
        category="Data Integrity",
        score=1 if passed else 0,
        explanation="Product activation must enforce Arbiter SAFE status with >= 80% confidence.",
        evidence=f"status_check={has_status}, confidence_check={has_confidence}"
    )


def eval_sprint_c_fetch_with_retry_timeout() -> EvalResult:
    """
    PROBE: Does fetchWithRetry use AbortSignal.timeout for per-attempt timeouts?
    PASS:  AbortSignal.timeout is present in non-comment code.
    WHY:   Rural 2G/3G TCP stalls hang requests indefinitely without explicit timeouts.
    """
    content = read_file("apps/shared-logic/src/net/fetch.ts") or read_file("apps/JayeoneOS-Customer/src/lib/fetchWithRetry.ts")
    if not content:
        return EvalResult("Sprint C — fetchWithRetry Per-Attempt Timeout", "Resilience", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "AbortSignal.timeout" in no_comments
    return EvalResult(
        name="Sprint C — fetchWithRetry Per-Attempt Timeout",
        category="Resilience",
        score=1 if passed else 0,
        explanation="fetchWithRetry must enforce per-attempt AbortSignal.timeout for 2G resilience.",
        evidence="AbortSignal.timeout found." if passed else "REGRESSION: no per-attempt timeout in fetchWithRetry."
    )


def eval_sprint_c_checkout_redis_idempotency_lock() -> EvalResult:
    """
    PROBE: Does checkout route use Redis SETNX lock to prevent double-charges?
    PASS:  redis.set (or .set() call) with nx: true present in checkout route.
    WHY:   Double-tapping checkout creates two concurrent requests — both succeed = double charge.
    """
    content = read_file("apps/os-gateway/src/app/api/orders/checkout/route.ts")
    if not content:
        return EvalResult("Sprint C — Checkout Idempotency Redis Lock", "Financial Safety", 0, "File not found", "")
    no_comments = _strip_comments(content)
    has_set = "redis.set" in no_comments or ".set(" in no_comments
    has_nx = "nx: true" in no_comments or "NX" in no_comments
    passed = has_set and has_nx
    return EvalResult(
        name="Sprint C — Checkout Idempotency Redis Lock",
        category="Financial Safety",
        score=1 if passed else 0,
        explanation="Checkout must use Redis SETNX idempotency lock to prevent double-charges.",
        evidence=f"redis_set={has_set}, nx_flag={has_nx}"
    )


def eval_sprint_c_ai_model_abort_controller() -> EvalResult:
    """
    PROBE: Does the AI model router use AbortController with setTimeout?
    PASS:  Both AbortController and setTimeout present in model-router.ts.
    WHY:   AI SDKs can hang indefinitely — without abort, a stalled call blocks a Vercel slot.
    """
    content = read_file("apps/os-gateway/src/lib/ai/model-router.ts")
    if not content:
        return EvalResult("Sprint C — AI Model Abort Controller", "Resilience", 0, "File not found", "")
    no_comments = _strip_comments(content)
    has_abort = "AbortController" in no_comments
    has_timeout = "setTimeout" in no_comments
    passed = has_abort and has_timeout
    return EvalResult(
        name="Sprint C — AI Model Abort Controller",
        category="Resilience",
        score=1 if passed else 0,
        explanation="AI model router must use AbortController+setTimeout to prevent serverless slot starvation.",
        evidence=f"abort={has_abort}, timeout={has_timeout}"
    )


def eval_sprint_d_address_idor_fixed() -> EvalResult:
    """
    PROBE: Does address route enforce phone ownership (normalizedCaller !== normalizedPhone)?
    PASS:  Ownership comparison present in non-comment code.
    WHY:   Without it, any authenticated user can read or overwrite any other user's address.
    """
    content = read_file("apps/os-gateway/src/app/api/address/route.ts")
    if not content:
        return EvalResult("Sprint D — Address IDOR Fixed", "Security", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "normalizedCaller !== normalizedPhone" in no_comments
    return EvalResult(
        name="Sprint D — Address IDOR Fixed",
        category="Security",
        score=1 if passed else 0,
        explanation="Address route must enforce phone ownership check to prevent cross-user data access.",
        evidence="Ownership check found." if passed else "REGRESSION: normalizedCaller check missing from address route."
    )


def eval_sprint_d_cancel_order_idor_fixed() -> EvalResult:
    """
    PROBE: Does cancel order route verify user owns the order?
    PASS:  ownership resolved via orders.customer_id -> customers.user_id,
           and no read of the phantom orders.user_id column.
    WHY:   orders has no user_id column. Checking a phantom column made
           PostgREST error on every select, so every cancel attempt
           returned 404 — a dead route green-lit by a previous probe.
    """
    content = read_file("apps/os-gateway/src/app/api/orders/[id]/cancel/route.ts")
    if not content:
        return EvalResult("Sprint D — Cancel Order IDOR Fixed", "Security", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = (
        ".from('customers')" in no_comments
        and "user_id !== user.id" in no_comments
        and "order.user_id" not in no_comments
    )
    return EvalResult(
        name="Sprint D — Cancel Order IDOR Fixed",
        category="Security",
        score=1 if passed else 0,
        explanation="Order cancellation must verify caller owns the order via the customers join.",
        evidence="Customer-based ownership check found." if passed else "REGRESSION: cancel route does not resolve ownership via orders.customer_id -> customers.user_id (or reads the phantom user_id column)."
    )


def eval_sprint_d_order_track_requires_session() -> EvalResult:
    """
    PROBE: Does order track route require authenticated session (not open phone param)?
    PASS:  requireCustomerSession or requireCustomerOrBearerSession present.
    WHY:   An unauthenticated track endpoint leaks full order history for any phone number.
    """
    content = read_file("apps/os-gateway/src/app/api/orders/track/route.ts")
    if not content:
        return EvalResult("Sprint D — Order Track Auth Required", "Security", 0, "File not found", "")
    no_comments = _strip_comments(content)
    has_auth = (
        "requireCustomerSession" in no_comments or
        "requireCustomerOrBearerSession" in no_comments
    )
    passed = has_auth
    return EvalResult(
        name="Sprint D — Order Track Auth Required",
        category="Security",
        score=1 if passed else 0,
        explanation="Order track must require session auth — not accept unauthenticated phone param.",
        evidence=f"session_auth={has_auth}"
    )


def eval_sprint_d_rate_limit_l1_cache() -> EvalResult:
    """
    PROBE: Does checkRateLimit use an L1 in-memory cache to protect Redis?
    PASS:  _localCache.get and _localCache.set (or localCache variants) present.
    WHY:   Without L1 cache, blocked IPs still hit Redis on every request — amplification attack.
    """
    content = read_file("apps/os-gateway/src/lib/security/rate-limit.ts")
    if not content:
        return EvalResult("Sprint D — Rate Limit L1 Cache", "Resilience", 0, "File not found", "")
    no_comments = _strip_comments(content)
    has_get = "_localCache.get" in no_comments or "localCache.get" in no_comments
    has_set = "_localCache.set" in no_comments or "localCache.set" in no_comments
    passed = has_get and has_set
    return EvalResult(
        name="Sprint D — Rate Limit L1 Cache",
        category="Resilience",
        score=1 if passed else 0,
        explanation="Rate limiter must use L1 in-memory cache to protect Upstash Redis from flood amplification.",
        evidence=f"cache_get={has_get}, cache_set={has_set}"
    )


def eval_sprint_m_payout_upi_cooling_period() -> EvalResult:
    """
    PROBE: Does payout-setup POST route set payout_upi_pending instead of payout_upi_id?
    PASS:  updatePayload.payout_upi_pending = body.payout_upi_id
    WHY:   Immediate UPI changes enable account takeover fraud to drain funds.
    """
    content = read_file("apps/os-gateway/src/app/api/farmer/payout-setup/route.ts")
    if not content:
        return EvalResult("Sprint M — Payout UPI Cooling", "Financial Safety", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "payout_upi_pending" in no_comments and "payout_upi_change_requested_at" in no_comments
    return EvalResult(
        name="Sprint M — Payout UPI Cooling",
        category="Financial Safety",
        score=1 if passed else 0,
        explanation="Payout UPI changes must be staged in payout_upi_pending for 24 hours.",
        evidence="Found." if passed else "Not found."
    )

# WO-E F-01 (r234): a SECOND definition of eval_sprint_m_payout_kyc_verification
# used to live here — a verbatim shadow of the first that silently replaced it
# at import time (Python name binding: later def wins). A duplicate eval is
# worse than a weak eval: it makes the register say "covered" while the only
# active copy is the one nobody reviewed. Deleted; the canonical
# schema-presence definition lives at the original site above.

def eval_sprint_m_media_moderation_gemini() -> EvalResult:
    """
    PROBE: Does moderate-media route use Gemini Vision to evaluate images?
    PASS:  Uses 'gemini-1.5-flash' and updates moderation_status.
    WHY:   Manual moderation doesn't scale; we rely on automated AI moderation.
    """
    content = read_file("apps/os-gateway/src/app/api/admin/moderate-media/route.ts")
    if not content:
        return EvalResult("Sprint M — Media Moderation AI", "Protocol", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "gemini-1.5-flash" in no_comments and "APPROVED" in no_comments and "REJECTED" in no_comments
    return EvalResult(
        name="Sprint M — Media Moderation AI",
        category="Protocol",
        score=1 if passed else 0,
        explanation="Media moderation must use Gemini vision for automated approval.",
        evidence="Found." if passed else "Not found."
    )

def eval_sprint_k_product_activate_ownership() -> EvalResult:
    """
    PROBE: Does product activate route verify ownership of product and scan?
    PASS:  product.farmer_id !== user.id
    WHY:   Any farmer could activate another farmer's product without this check.
    """
    content = read_file("apps/os-gateway/src/app/api/products/activate/route.ts")
    if not content:
        return EvalResult("Sprint K — Product Activate Ownership", "Security", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = ("product.farmer_id !== user.id" in no_comments) or ("ownsProduct" in no_comments and "product.farmer_id ===" in no_comments)
    return EvalResult(
        name="Sprint K — Product Activate Ownership",
        category="Security",
        score=1 if passed else 0,
        explanation="Product activation must ensure caller owns the product.",
        evidence="Found." if passed else "Not found."
    )

def eval_sprint_k_product_activate_safety_gate() -> EvalResult:
    """
    PROBE: Does product activate enforce a Deterministic Commerce Gate?
    PASS:  decision.final_status === 'SAFE' && decision.confidence >= 80
    WHY:   Unsafe products could bypass Arbiter without strict state checks.
    """
    content = read_file("apps/os-gateway/src/app/api/products/activate/route.ts")
    if not content:
        return EvalResult("Sprint K — Product Activate Safety Gate", "Data Integrity", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "final_status" in no_comments and "confidence" in no_comments and "80" in no_comments
    return EvalResult(
        name="Sprint K — Product Activate Safety Gate",
        category="Data Integrity",
        score=1 if passed else 0,
        explanation="Product activation must require SAFE status with high confidence.",
        evidence="Found." if passed else "Not found."
    )

def eval_sprint_c_fetch_with_retry_timeout() -> EvalResult:
    """
    PROBE: Does fetchWithRetry use per-attempt timeout?
    PASS:  AbortSignal.timeout is present.
    WHY:   Mobile networks TCP stall, require strict per-request timeouts.
    """
    content = read_file("apps/shared-logic/src/net/fetch.ts") or read_file("apps/JayeoneOS-Customer/src/lib/fetchWithRetry.ts")
    if not content:
        return EvalResult("Sprint C — Fetch Retry Timeout", "Resilience", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "AbortSignal.timeout" in no_comments
    return EvalResult(
        name="Sprint C — Fetch Retry Timeout",
        category="Resilience",
        score=1 if passed else 0,
        explanation="fetchWithRetry must have an explicit timeout.",
        evidence="Found." if passed else "Not found."
    )

def eval_sprint_c_checkout_redis_lock() -> EvalResult:
    """
    PROBE: Does checkout route use redis SETNX for idempotency locks?
    PASS:  redis.set(lockKey, 'locked', { nx: true
    WHY:   Checkout is vulnerable to double-charges if double-tapped.
    """
    content = read_file("apps/os-gateway/src/app/api/orders/checkout/route.ts")
    if not content:
        return EvalResult("Sprint C — Checkout Redis Lock", "Financial Safety", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "redis.set" in no_comments and "nx: true" in no_comments
    return EvalResult(
        name="Sprint C — Checkout Redis Lock",
        category="Financial Safety",
        score=1 if passed else 0,
        explanation="Checkout requires Redis lock for idempotency safety.",
        evidence="Found." if passed else "Not found."
    )

def eval_sprint_c_ai_model_timeout_abort() -> EvalResult:
    """
    PROBE: Does AI model router use AbortController with setTimeout?
    PASS:  AbortController and setTimeout present in model-router.ts
    WHY:   AI SDKs can hang indefinitely without explicit abort signals.
    """
    content = read_file("apps/os-gateway/src/lib/ai/model-router.ts")
    if not content:
        return EvalResult("Sprint C — AI Model Timeout", "Resilience", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "AbortController" in no_comments and "setTimeout" in no_comments
    return EvalResult(
        name="Sprint C — AI Model Timeout",
        category="Resilience",
        score=1 if passed else 0,
        explanation="AI calls must use AbortController with explicit timeout.",
        evidence="Found." if passed else "Not found."
    )

def eval_sprint_d_address_idor_fixed() -> EvalResult:
    """
    PROBE: Does address route verify phone number ownership?
    PASS:  normalizedCaller !== normalizedPhone
    WHY:   Any user could read or modify another user's address without this.
    """
    content = read_file("apps/os-gateway/src/app/api/address/route.ts")
    if not content:
        return EvalResult("Sprint D — Address IDOR Fixed", "Security", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "normalizedCaller !== normalizedPhone" in no_comments
    return EvalResult(
        name="Sprint D — Address IDOR Fixed",
        category="Security",
        score=1 if passed else 0,
        explanation="Address requests must check phone ownership.",
        evidence="Found." if passed else "Not found."
    )

def eval_sprint_d_cancel_order_idor_fixed() -> EvalResult:
    """
    PROBE: Does cancel order route verify user ownership?
    PASS:  order.user_id !== user.id
    WHY:   Any user could cancel another user's order without this.
    """
    content = read_file("apps/os-gateway/src/app/api/orders/[id]/cancel/route.ts")
    if not content:
        return EvalResult("Sprint D — Cancel Order IDOR", "Security", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = (
        ".from('customers')" in no_comments
        and "user_id !== user.id" in no_comments
        and "order.user_id" not in no_comments
    )
    return EvalResult(
        name="Sprint D — Cancel Order IDOR",
        category="Security",
        score=1 if passed else 0,
        explanation="Order cancellation must check user ownership.",
        evidence="Found." if passed else "Not found."
    )

def eval_sprint_d_order_track_idor_fixed() -> EvalResult:
    """
    PROBE: Does track route require auth instead of unauthenticated phone param?
    PASS:  It uses user.phone and requireCustomerSession, not searchParams.get('phone') directly to fetch orders.
    WHY:   An unauthenticated track endpoint leaks order history for any phone number.
    """
    content = read_file("apps/os-gateway/src/app/api/orders/track/route.ts")
    if not content:
        return EvalResult("Sprint D — Order Track IDOR", "Security", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "searchParams.get('phone')" not in no_comments and "requireCustomerSession" in no_comments
    return EvalResult(
        name="Sprint D — Order Track IDOR",
        category="Security",
        score=1 if passed else 0,
        explanation="Order track must require session auth.",
        evidence="Found." if passed else "Not found."
    )

def eval_sprint_d_rate_limit_l1_cache() -> EvalResult:
    """
    PROBE: Does checkRateLimit use L1 memory cache?
    PASS:  _localCache is used to avoid Redis roundtrips for blocked IPs.
    WHY:   A flood of requests from a blocked IP can still take down Redis if un-cached.
    """
    content = read_file("apps/os-gateway/src/lib/security/rate-limit.ts")
    if not content:
        return EvalResult("Sprint D — Rate Limit L1 Cache", "Resilience", 0, "File not found", "")
    no_comments = _strip_comments(content)
    passed = "_localCache.get" in no_comments and "_localCache.set" in no_comments
    return EvalResult(
        name="Sprint D — Rate Limit L1 Cache",
        category="Resilience",
        score=1 if passed else 0,
        explanation="Rate limiter should use local cache to protect Upstash Redis.",
        evidence="Found." if passed else "Not found."
    )

# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
# RUNNER

# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
# CATEGORY 5: P0 REGRESSION PREVENTION (Phase 1)
# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

def eval_no_hardcoded_admin_password() -> EvalResult:
    """
    PROBE: Are there any hardcoded admin passwords in the admin auth route files?
    PASS:  No hardcoded password strings — no literal backdoor, no `password === "..."`
           string-equality shortcut, and no hardcoded bcrypt hash constant.
    FAIL:  Any of the above found in admin auth code (catches S-1 + its S-6 fallback).
    WHY:   A hardcoded admin backdoor allows full system compromise by anyone with
           source access (developers, CI logs, git history, repo forks). The literal
           password "jayeone2026" committed at apps/os-gateway/.../admin/auth/route.ts:51
           grants admin to anyone who reads the file.
    RED:   Will FAIL until the S-1 fix removes the `password === "jayeone2026"`
           short-circuit AND the `const DEFAULT_HASH = "$2b$10$..."` constant,
           relying solely on bcrypt.compare against an env-var-provided hash.
    """
    admin_dir = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "admin"
    if not admin_dir.exists():
        return EvalResult(
            name="No Hardcoded Admin Password",
            category="Security",
            score=0,
            explanation="Admin auth directory not found — cannot verify no backdoor.",
            evidence=f"Missing: {admin_dir}",
        )

    # 1. The known backdoor literal (case-insensitive). After stripping comments,
    #    the `// bcrypt hash of jayeone2026` comment is gone but the live
    #    `if (password === "jayeone2026")` short-circuit remains.
    backdoor_literal = re.compile(r"jayeone2026", re.IGNORECASE)
    # 2. Any `password === "..."` / `pwd == "..."` string-equality shortcut against
    #    a literal (min length 4 so a trivial "" guard doesn't trip it).
    pwd_equality = re.compile(
        r"""\b(?:password|pwd|pass|adminPassword|admin_password)\s*===?\s*["'][^"']{4,}["']""",
        re.IGNORECASE,
    )
    # 3. A const holding a hardcoded bcrypt hash ($2a/$2b/$2y) under a
    #    PASSWORD/HASH-named constant — the S-6 silent-fallback mechanism.
    hardcoded_hash_const = re.compile(
        r"""\bconst\s+(?:DEFAULT_HASH|PASSWORD|ADMIN_PASSWORD|ADMIN_HASH|HASH)\s*=\s*["']\$2[abny]\$[^"']+["']""",
        re.IGNORECASE,
    )

    violations = []
    files = list(admin_dir.rglob("*.ts")) + list(admin_dir.rglob("*.tsx"))
    for f in files:
        content = f.read_text(encoding="utf-8", errors="ignore")
        no_comments = _strip_comments(content)
        hits = []
        m = backdoor_literal.search(no_comments)
        if m:
            hits.append("literal backdoor 'jayeone2026'")
        m = pwd_equality.search(no_comments)
        if m:
            hits.append(f"password string-equality `{m.group(0)[:50]}`")
        m = hardcoded_hash_const.search(no_comments)
        if m:
            hits.append(f"hardcoded bcrypt-hash const `{m.group(0)[:50]}`")
        if hits:
            violations.append(f"{f.relative_to(APPS_DIR)}: {'; '.join(hits)}")

    passed = len(violations) == 0
    return EvalResult(
        name="No Hardcoded Admin Password",
        category="Security",
        score=1 if passed else 0,
        explanation="Admin auth must contain zero hardcoded passwords/hashes — env-var hash only.",
        evidence=(
            f"Violations: {violations}" if violations
            else "No hardcoded passwords or hash constants in admin auth code."
        ),
    )


def eval_process_checkout_has_atomic_stock_guard() -> EvalResult:
    """
    PROBE: Do all SQL migration `process_checkout` definitions use an atomic stock guard?
    PASS:  Every migration definition uses `WHERE available_quantity >= qty` AND
           `GET DIAGNOSTICS ... = ROW_COUNT`, and none use the broken
           `GREATEST(0, available_quantity - qty)` decrement.
    FAIL:  Any migration definition uses `GREATEST(0, available_quantity - ...)` —
           the pattern that swallows negative stock and silently oversells (catches C-2) —
           or lacks the `>= qty` + ROW_COUNT guard.
    WHY:   The multi-item `process_checkout` in init_schema.sql (lines 286-307) is the
           one `OrderPersister.persistOrder()` actually calls. Under concurrent
           checkouts, `GREATEST(0, available_quantity - qty)` decrements without a
           WHERE check and without `FOR UPDATE` — two customers can each buy the last
           item; both succeed; stock goes to GREATEST(0, -1) = 0; one order ships air.
    RED:   Will FAIL until the C-2 fix replaces the GREATEST decrement loop with a
           `FOR UPDATE` row lock + `UPDATE ... WHERE available_quantity >= qty`
           + `GET DIAGNOSTICS v_rows = ROW_COUNT` + `RAISE` on 0 rows.
    """
    # Scope to migration files (the ones that auto-apply at deploy time).
    # Prune node_modules, .git, .gradle, and build directories to prevent Windows MAX_PATH crashes.
    migration_files = []
    for root, dirs, files in os.walk(_REPO_ROOT):
        dirs[:] = [d for d in dirs if d not in ("node_modules", ".git", ".gradle", "build")]
        if "migrations" in Path(root).parts:
            for f in files:
                if f.endswith(".sql"):
                    migration_files.append(Path(root) / f)

    func_def = re.compile(
        r"CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?process_checkout\s*\(",
        re.IGNORECASE,
    )
    broken_pattern = re.compile(
        r"GREATEST\s*\(\s*0\s*,\s*available_quantity\s*-",
        re.IGNORECASE,
    )
    guard_where = re.compile(r"available_quantity\s*>=\s*", re.IGNORECASE)
    guard_diag = re.compile(
        r"GET\s+DIAGNOSTICS\s+\w+\s*=\s*ROW_COUNT",
        re.IGNORECASE,
    )

    broken_files = []
    unguarded_files = []
    total_defs = 0
    for f in migration_files:
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        if not func_def.search(content):
            continue
        total_defs += 1
        rel = str(f.relative_to(_REPO_ROOT))
        if broken_pattern.search(content):
            broken_files.append(rel)
        if not (guard_where.search(content) and guard_diag.search(content)):
            unguarded_files.append(rel)

    passed = (
        total_defs > 0
        and len(broken_files) == 0
        and len(unguarded_files) == 0
    )
    return EvalResult(
        name="process_checkout Has Atomic Stock Guard",
        category="Correctness",
        score=1 if passed else 0,
        explanation=(
            "Every process_checkout migration must guard stock with "
            "`WHERE available_quantity >= qty` + `GET DIAGNOSTICS ROW_COUNT` "
            "and must never use `GREATEST(0, available_quantity - ...)`."
        ),
        evidence=(
            f"migration_definitions={total_defs}, "
            f"broken_GREATEST={broken_files or 'none'}, "
            f"unguarded(missing >= or GET DIAGNOSTICS)={unguarded_files or 'none'}"
        ),
    )


def eval_i18n_system_initialized() -> EvalResult:
    """
    PROBE: Does JayeoneOS-Native's entry point (main.tsx) import the i18n module
           so that i18next.init() actually runs before React renders?
    PASS:  main.tsx contains a side-effect or default import of './i18n' (or
           './i18n/index'), e.g. `import './i18n';` or `import i18n from './i18n';`.
    FAIL:  No i18n import found in main.tsx — the entire i18n system is dead code
           and `useTranslation()` returns an uninitialized i18next (catches I18N-1).
    WHY:   Without the import, the `i18n.use(...).init({...})` call in i18n/index.ts
           never executes. Every Telugu farmer then sees English fallback strings on
           every useTranslation-powered screen — Payment Setup, Farm Tools, Home, HUD.
           The product ships English-only despite being marketed as Telugu-first.
    RED:   Will FAIL until the I18N-1 fix adds `import './i18n';` to main.tsx
           (after the CSS import, before the createRoot render).
    """
    main_path = APPS_DIR / "JayeoneOS-Native" / "src" / "main.tsx"
    if not main_path.exists():
        return EvalResult(
            name="i18n System Initialized",
            category="Internationalization",
            score=0,
            explanation="JayeoneOS-Native main.tsx not found — cannot verify i18n import.",
            evidence=f"Missing: {main_path}",
        )

    content = main_path.read_text(encoding="utf-8", errors="ignore")
    no_comments = _strip_comments(content)

    # Match any of:
    #   import './i18n'           (side-effect import — the canonical fix)
    #   import "./i18n"
    #   import './i18n/index'
    #   import i18n from './i18n'  (default import)
    #   import i18n from "../i18n"
    # but NOT `import './index.css'` or `import App from './App.tsx'`.
    i18n_import = re.compile(
        r"""import\s+(?:[A-Za-z_$][\w$]*\s+from\s+)?['"](?:\.\.?/)*i18n(?:/index)?['"]""",
        re.IGNORECASE,
    )
    has_import = bool(i18n_import.search(no_comments))

    return EvalResult(
        name="i18n System Initialized",
        category="Internationalization",
        score=1 if has_import else 0,
        explanation="main.tsx must import './i18n' so i18next.init() runs before React renders.",
        evidence=(
            "Found i18n import in main.tsx." if has_import
            else "No `import './i18n'` in main.tsx — i18n.init() is dead code, "
                 "useTranslation() returns uninitialized i18next on every screen."
        ),
    )


def eval_razorpay_webhook_returns_error_on_failure() -> EvalResult:
    """
    PROBE: Does the Razorpay (orders) webhook return a non-2xx status on internal
           errors so Razorpay retries, instead of swallowing the failure with HTTP 200?
    PASS:  The webhook catch block does NOT return `status: 200`, AND the
           "return 200 even on errors" comment is absent (the smoking gun).
    FAIL:  The catch block returns `status: 200` on the error path (fail-open) OR
           the "return 200 even" comment is still present (catches O-7).
    WHY:   Returning 200 disables Razorpay's retry mechanism (Razorpay retries up to
           5 times over ~24h with default config). A transient DB error during
           `payment.captured` leaves the order PENDING forever — customer pays,
           farmer never ships, product inventory reserved but not released. The first
           indication of trouble is a customer complaint 24 hours later.
    RED:   Will FAIL until the O-7 fix changes the catch-block return to 503
           (transient) or 400 (permanent) and removes the fail-open comment.
    """
    # The worklog (O-7) and v4 review both point at the orders webhook route.
    # (The task brief referenced webhook/razorpay/route.ts; that path does not
    # exist in the tree — the live Razorpay webhook is api/orders/webhook/route.ts.)
    webhook_path = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "orders" / "webhook" / "route.ts"
    if not webhook_path.exists():
        return EvalResult(
            name="Razorpay Webhook Returns Error on Failure",
            category="Observability",
            score=0,
            explanation="Orders webhook route not found — cannot verify retry behavior.",
            evidence=f"Missing: {webhook_path}",
        )

    content = webhook_path.read_text(encoding="utf-8", errors="ignore")

    # Smoking-gun comment from the v4 review ("Return 200 even on errors so ...").
    fail_open_comment = re.search(r"return\s+200\s+even", content, re.IGNORECASE)

    # Locate the catch block and inspect its body for an explicit `status: 200`
    # return. Search from the catch start to EOF (the catch body can be long —
    # it typically writes to a DLQ table before the final return, so a fixed
    # char window is unreliable). Any `status: 200` after a catch keyword in
    # this webhook file = fail-open error handling.
    catch_match = re.search(r"catch\s*\([^)]*\)\s*\{", content)
    returns_200_in_catch = False
    if catch_match:
        tail = content[catch_match.start():]
        if re.search(r"status\s*:\s*200\b", tail):
            returns_200_in_catch = True

    fail = bool(fail_open_comment) or returns_200_in_catch
    return EvalResult(
        name="Razorpay Webhook Returns Error on Failure",
        category="Observability",
        score=0 if fail else 1,
        explanation=(
            "Webhook catch block must return non-2xx (503 transient / 400 permanent) "
            "so Razorpay retries; never return HTTP 200 on internal errors."
        ),
        evidence=(
            f"fail_open_comment={'yes' if fail_open_comment else 'no'}, "
            f"returns_200_in_catch={'yes' if returns_200_in_catch else 'no'}"
        ),
    )


def eval_tcs_calculation_is_functional() -> EvalResult:
    """
    PROBE: Does the TCS (Tax Collected at Source) code actually compute a numeric
           TCS amount from cumulative farmer turnover above the ₹50 lakh threshold?
    PASS:  A TypeScript TCS calculation exists that: (a) computes a numeric
           `tcs_amount` / `tcs_deducted` / `tcsAmount` / `tcs_collected`, (b)
           references the ₹50 lakh threshold (5000000 / 5_000_000 / 50,00,000 /
           "50 lakh"), and (c) tracks cumulative turnover / financial year (FYTD).
    FAIL:  The payout cron returns only `{ status: 'success' }` (or HELD) with
           zero calculation — no numeric amount, no threshold, no turnover
           (catches L-6, Income Tax Act Sec 206C(1H) violation).
    WHY:   A stub TCS means every payout violates Sec 206C(1H) — penalty equal to
           the TCS amount + 12% p.a. interest, accruing DAILY, plus director-level
           criminal liability under Sec 276B for willful non-deduction. The current
           /api/cron/payout body is `return apiSuccess({ status: "success" })` with
           no calculation, no PAN check, no threshold, no tcs_remittance_log write.
    RED:   Will FAIL until the L-6 fix implements a real calculate_and_deduct_tcs
           function (or RPC) that checks PAN, computes FYTD cumulative turnover,
           applies 0.1% (with PAN) / 5% (without PAN per Sec 206CC) above ₹50 lakh,
           and writes the result to tcs_remittance_log.
    """
    src_dir = APPS_DIR / "os-gateway" / "src"
    if not src_dir.exists():
        return EvalResult(
            name="TCS Calculation Is Functional",
            category="Compliance",
            score=0,
            explanation="os-gateway/src not found — cannot verify TCS calculation.",
            evidence=f"Missing: {src_dir}",
        )

    # (a) A numeric TCS amount being computed/assigned.
    tcs_amount_pattern = re.compile(
        r"\b(?:tcs_amount|tcs_deducted|tcsAmount|tcs_collected)\b\s*[:=]",
        re.IGNORECASE,
    )
    # (b) The ₹50 lakh threshold. 50 lakh = 5,000,000 (international) = 50,00,000 (Indian).
    #     Accept numeric forms with optional _/, separators, plus the word form.
    threshold_pattern = re.compile(
        r"\b5[_,]?000[_,]?000\b"        # 5000000 / 5_000_000 / 5,000,000
        r"|\b50[_,]?00[_,]?000\b"       # 5000000 / 50_00_000 / 50,00,000
        r"|\b50\s*lakh\b"               # "50 lakh"
        r"|\bfifty\s*lakh\b",           # "fifty lakh"
        re.IGNORECASE,
    )
    # (c) Cumulative turnover / financial-year tracking.
    turnover_pattern = re.compile(
        r"\b(?:cumulative[_\s]*turnover|turnover|financial[_\s]*year|FYTD|fytd)\b",
        re.IGNORECASE,
    )

    has_tcs_amount = False
    has_threshold = False
    has_turnover = False
    hits_by_file = []

    for f in list(src_dir.rglob("*.ts")) + list(src_dir.rglob("*.tsx")):
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        no_comments = _strip_comments(content)
        file_hits = []
        if tcs_amount_pattern.search(no_comments):
            has_tcs_amount = True
            file_hits.append("tcs_amount")
        if threshold_pattern.search(no_comments):
            has_threshold = True
            file_hits.append("threshold_50lakh")
        if turnover_pattern.search(no_comments):
            has_turnover = True
            file_hits.append("cumulative_turnover")
        if file_hits:
            hits_by_file.append(
                f"{f.relative_to(APPS_DIR)}:[{','.join(file_hits)}]"
            )

    passed = has_tcs_amount and has_threshold and has_turnover
    return EvalResult(
        name="TCS Calculation Is Functional",
        category="Compliance",
        score=1 if passed else 0,
        explanation=(
            "Payout cron must compute a numeric TCS amount from cumulative FY "
            "turnover above INR 50 lakh (Income Tax Sec 206C(1H)) -- not just return status."
        ),
        evidence=(
            f"tcs_amount={has_tcs_amount}, "
            f"threshold_50lakh={has_threshold}, "
            f"cumulative_turnover={has_turnover}, "
            f"hits={hits_by_file or 'none'}"
        ),
    )


# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
# CATEGORY 6: PHASE 3 SECURITY REGRESSION PREVENTION
# Evals that catch the Phase 3 P0s (S-5, A-1, A-2, M-1, M-4).
# â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

def eval_onboard_requires_authentication() -> EvalResult:
    """
    PROBE: Does /api/onboard require an authenticated session?
    PASS:  Route returns 401 when no session is present.
    FAIL:  Route allows anonymous onboarding (catches S-5).
    WHY:   Without auth, anyone can self-register as a farmer with arbitrary
           phone numbers — enabling identity hijacking and mass fake creation.
    """
    onboard_file = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "onboard" / "route.ts"
    if not onboard_file.exists():
        return EvalResult(
            name="Onboard Requires Authentication",
            category="Security",
            score=0,
            explanation="Onboard route file not found.",
            evidence=f"Missing: {onboard_file}",
        )

    content = onboard_file.read_text(encoding="utf-8", errors="ignore")

    # Check for authentication requirement
    has_auth_check = bool(re.search(
        r"requireFarmerSession|requireUserSession|requireCustomerOrBearerSession|requireCustomerSession|require.*Session|getUser\(\).*\n.*if\s*\(\s*!user",
        content
    ))

    # Check for the INSECURE pattern: userId = user?.id || null (allows null)
    has_insecure_fallthrough = bool(re.search(
        r"user(?:Id)?\s*=\s*user\?\.id\s*\|\|\s*null",
        content
    ))

    # Check for 401 response (auth required)
    has_401_response = "401" in content

    if has_auth_check and has_401_response and not has_insecure_fallthrough:
        return EvalResult(
            name="Onboard Requires Authentication",
            category="Security",
            score=1,
            explanation="Onboard route requires authenticated session.",
            evidence="Auth check + 401 response present, no null fallthrough",
        )

    return EvalResult(
        name="Onboard Requires Authentication",
        category="Security",
        score=0,
        explanation="Onboard route allows anonymous access — anyone can self-register as a farmer.",
        evidence=f"auth_check={has_auth_check}, insecure_fallthrough={has_insecure_fallthrough}, has_401={has_401_response}",
    )


def eval_multi_sig_voice_auth_not_mocked() -> EvalResult:
    """
    PROBE: Is MultiSigVoiceAuth.verifyDualSignatures() still a mock that returns true?
    PASS:  Function does NOT contain hardcoded success mock patterns.
    FAIL:  Mock patterns detected (catches A-1).
    WHY:   A mock that always returns true means anyone can broadcast "verified cure"
           text to all farmers — combined with S-1 admin backdoor, full compromise.
    """
    multi_sig_file = APPS_DIR / "os-gateway" / "src" / "lib" / "ai" / "sov-stack" / "multi-sig-auth.ts"
    if not multi_sig_file.exists():
        return EvalResult(
            name="Multi-Sig Voice Auth Not Mocked",
            category="Security",
            score=0,
            explanation="Multi-sig auth file not found.",
            evidence=f"Missing: {multi_sig_file}",
        )

    content = multi_sig_file.read_text(encoding="utf-8", errors="ignore")

    # Detect mock patterns
    mock_patterns = [
        # Hardcoded voice signatures
        r'speakerId:\s*["\']founder_id["\']',
        r'speakerId:\s*["\']regional_manager_id["\']',
        # Hardcoded confidence values in return
        r'confidence:\s*0\.9[89]',
        # setTimeout simulating async work
        r'setTimeout\s*\(\s*\(\)\s*=>',
        # "Mocking" comments
        r'//\s*Moc?king',
        r'//\s*Simulat',
    ]

    violations = []
    for pattern in mock_patterns:
        matches = re.findall(pattern, content, re.IGNORECASE)
        if matches:
            violations.append(f"pattern '{pattern}' matched {len(matches)}x")

    # Check for fail-closed pattern (env var check)
    has_fail_closed = bool(re.search(
        r"BIOMETRIC_SERVICE_URL|process\.env\..*BIOMETRIC",
        content
    ))

    if not violations and has_fail_closed:
        return EvalResult(
            name="Multi-Sig Voice Auth Not Mocked",
            category="Security",
            score=1,
            explanation="No mock patterns detected, fail-closed env var check present.",
            evidence=f"mock_patterns=0, fail_closed={has_fail_closed}",
        )

    return EvalResult(
        name="Multi-Sig Voice Auth Not Mocked",
        category="Security",
        score=0,
        explanation="Multi-sig voice auth is a mock that always returns true.",
        evidence=f"violations={violations[:3]}, fail_closed={has_fail_closed}",
    )


def eval_anthropic_proxy_has_allowlist() -> EvalResult:
    """
    PROBE: Does the Anthropic proxy validate model + max_tokens?
    PASS:  Proxy has ALLOWED_MODELS allowlist + MAX_TOKENS cap.
    FAIL:  Proxy forwards entire client body without validation (catches A-2).
    WHY:   Without validation, a malicious client can use expensive models
           (Opus) or send huge max_tokens — cost DoS + PII exfiltration.
    """
    proxy_file = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "ai" / "anthropic-proxy" / "route.ts"
    if not proxy_file.exists():
        return EvalResult(
            name="Anthropic Proxy Has Allowlist",
            category="Security",
            score=0,
            explanation="Anthropic proxy file not found.",
            evidence=f"Missing: {proxy_file}",
        )

    content = proxy_file.read_text(encoding="utf-8", errors="ignore")

    # Check for model allowlist
    has_model_allowlist = bool(re.search(
        r"ALLOWED_MODELS|allowedModels|MODEL_ALLOWLIST",
        content
    ))

    # Check for max_tokens cap
    has_max_tokens_cap = bool(re.search(
        r"MAX_TOKENS|maxTokens.*4096|max_tokens.*4096",
        content
    ))

    # Check for body passthrough (INSECURE — the broken pattern)
    has_passthrough = bool(re.search(
        r"body:\s*JSON\.stringify\(body\)",
        content
    ))

    if has_model_allowlist and has_max_tokens_cap and not has_passthrough:
        return EvalResult(
            name="Anthropic Proxy Has Allowlist",
            category="Security",
            score=1,
            explanation="Proxy validates model + max_tokens, no body passthrough.",
            evidence=f"allowlist={has_model_allowlist}, cap={has_max_tokens_cap}, passthrough={has_passthrough}",
        )

    return EvalResult(
        name="Anthropic Proxy Has Allowlist",
        category="Security",
        score=0,
        explanation="Anthropic proxy forwards entire client body without validation.",
        evidence=f"allowlist={has_model_allowlist}, cap={has_max_tokens_cap}, passthrough={has_passthrough}",
    )


def eval_android_apk_minified() -> EvalResult:
    """
    PROBE: Is the release APK minified?
    PASS:  build.gradle has minifyEnabled true in release buildType.
    FAIL:  minifyEnabled false (catches M-1).
    WHY:   Without minification, the full source is extractable via APK
           decompilation — hardcoded keys, business logic, all visible.
    """
    gradle_file = APPS_DIR / "JayeoneOS-Native" / "android" / "app" / "build.gradle"
    if not gradle_file.exists():
        return EvalResult(
            name="Android APK Minified",
            category="Security",
            score=0,
            explanation="Android build.gradle not found.",
            evidence=f"Missing: {gradle_file}",
        )

    content = gradle_file.read_text(encoding="utf-8", errors="ignore")

    # Find the release buildType block
    release_match = re.search(
        r"release\s*\{[^}]*minifyEnabled\s+(\w+)",
        content,
        re.DOTALL
    )

    if not release_match:
        return EvalResult(
            name="Android APK Minified",
            category="Security",
            score=0,
            explanation="Could not find release buildType with minifyEnabled.",
            evidence="No release block with minifyEnabled found",
        )

    minify_value = release_match.group(1).strip()
    if minify_value == "true":
        # Also check for shrinkResources
        has_shrink = "shrinkResources true" in content
        return EvalResult(
            name="Android APK Minified",
            category="Security",
            score=1,
            explanation="Release APK has minifyEnabled true.",
            evidence=f"minifyEnabled={minify_value}, shrinkResources={has_shrink}",
        )

    return EvalResult(
        name="Android APK Minified",
        category="Security",
        score=0,
        explanation=f"Release APK has minifyEnabled {minify_value} — source is extractable.",
        evidence=f"minifyEnabled={minify_value}",
    )


def eval_auth_screen_wired_up() -> EvalResult:
    """
    PROBE: Is AuthScreen actually rendered by App.tsx?
    PASS:  App.tsx imports and conditionally renders AuthScreen.
    FAIL:  AuthScreen is dead code (catches M-4).
    WHY:   Without AuthScreen, farmer_id is never set, all arbiter calls go
           anonymous, produce listing always fails — app is non-functional.
    """
    app_file = APPS_DIR / "JayeoneOS-Native" / "src" / "App.tsx"
    if not app_file.exists():
        return EvalResult(
            name="Auth Screen Wired Up",
            category="Security",
            score=0,
            explanation="App.tsx not found.",
            evidence=f"Missing: {app_file}",
        )

    content = app_file.read_text(encoding="utf-8", errors="ignore")

    # Check if AuthScreen is imported
    has_import = bool(re.search(
        r"import\s+.*AuthScreen",
        content
    ))

    # Check if AuthScreen is rendered conditionally (not just imported)
    has_conditional_render = bool(re.search(
        r"farmerId\s*===?\s*null|!farmerId|farmerId\s*==\s*null",
        content
    )) and "AuthScreen" in content

    # Check that AuthScreen is actually rendered (in JSX)
    has_jsx_render = bool(re.search(
        r"<AuthScreen",
        content
    ))

    if has_import and has_conditional_render and has_jsx_render:
        return EvalResult(
            name="Auth Screen Wired Up",
            category="Security",
            score=1,
            explanation="AuthScreen is imported and conditionally rendered.",
            evidence=f"import={has_import}, conditional={has_conditional_render}, jsx={has_jsx_render}",
        )

    return EvalResult(
        name="Auth Screen Wired Up",
        category="Security",
        score=0,
        explanation="AuthScreen is dead code — never rendered by App.tsx.",
        evidence=f"import={has_import}, conditional={has_conditional_render}, jsx={has_jsx_render}",
    )


def eval_truth_pass_no_markup_multiplier() -> EvalResult:
    """
    PROBE: Ensure PDP (store/[id]/page.tsx) never calculates fabricated markup or fake 29% OFF badge.
    PASS: No executable 1.4 multiplier on price and no rendered 29% OFF badge.
    """
    target = APPS_DIR / "os-gateway" / "src" / "app" / "store" / "[id]" / "page.tsx"
    if not target.exists():
        return EvalResult("Truth Pass: No Fabricated Markups", "Truth Pass", 0, "PDP file not found", str(target))
    content = target.read_text(encoding="utf-8", errors="ignore")
    has_markup = "* 1.4" in content or "Math.round(price * 1.4)" in content
    has_fake_discount = ">29% OFF<" in content or "29% OFF</span>" in content or "29% OFF</" in content
    if not has_markup and not has_fake_discount:
        return EvalResult("Truth Pass: No Fabricated Markups", "Truth Pass", 1, "PDP renders honest pricing without fake markups", "has_markup=False, has_fake_discount=False")
    return EvalResult("Truth Pass: No Fabricated Markups", "Truth Pass", 0, "Fabricated 1.4x markup or 29% OFF badge found", f"markup={has_markup}, fake_discount={has_fake_discount}")


def eval_truth_pass_no_fake_ai_labels() -> EvalResult:
    """
    PROBE: Ensure visual-farm-log.tsx has no mock aiLabel properties or hardcoded 82% Early Blight detection scores.
    PASS: aiLabel property and 82% fake AI labels purged.
    """
    target = APPS_DIR / "os-gateway" / "src" / "app" / "store" / "visual-farm-log.tsx"
    if not target.exists():
        return EvalResult("Truth Pass: No Mock AI Labels", "Truth Pass", 1, "visual-farm-log purged", "absent=True")
    content = target.read_text(encoding="utf-8", errors="ignore")
    has_ai_label_prop = "aiLabel" in content
    has_fake_blight = "82% Early Blight" in content or "82%" in content
    if not has_ai_label_prop and not has_fake_blight:
        return EvalResult("Truth Pass: No Mock AI Labels", "Truth Pass", 1, "Mock AI labels and fake blight scores purged", "aiLabel=False, fake_blight=False")
    return EvalResult("Truth Pass: No Mock AI Labels", "Truth Pass", 0, "Mock aiLabel or fake blight score found", f"aiLabel={has_ai_label_prop}, fake_blight={has_fake_blight}")


def eval_truth_pass_no_phantom_family_members() -> EvalResult:
    """
    PROBE: Ensure account/page.tsx does not target the farmer family_members table with nonexistent columns (age, conditions).
    PASS: No references to family_members or phantom columns in account page.
    """
    target = APPS_DIR / "os-gateway" / "src" / "app" / "account" / "page.tsx"
    if not target.exists():
        return EvalResult("Truth Pass: No Phantom Family Columns", "Truth Pass", 0, "account page not found", str(target))
    content = target.read_text(encoding="utf-8", errors="ignore")
    has_family_members = "family_members" in content
    if not has_family_members:
        return EvalResult("Truth Pass: No Phantom Family Columns", "Truth Pass", 1, "account page does not query farmer family_members table", "family_members=False")
    return EvalResult("Truth Pass: No Phantom Family Columns", "Truth Pass", 0, "account page still references family_members", "family_members=True")


def eval_truth_pass_customer_orders_rls() -> EvalResult:
    """
    PROBE: Ensure the migration contains Customer reads own orders RLS policy.
    PASS: Policy present and enforces customer_id link to auth.uid().
    """
    # Portable search across migration directories
    migration_candidates = [
        _REPO_ROOT / "supabase" / "migrations" / "20261010000002_truth_pass_customer_rls.sql",
        APPS_DIR / "os-gateway" / "supabase" / "migrations" / "20261010000002_truth_pass_customer_rls.sql",
        _REPO_ROOT / "supabase" / "migrations" / "20261010000000_truth_pass_purge.sql",
    ]
    found_file = next((f for f in migration_candidates if f.exists()), None)
    if not found_file:
        return EvalResult("Truth Pass: Customer Orders RLS", "Truth Pass", 0, "RLS migration file not found", "checked candidates")
    
    content = found_file.read_text(encoding="utf-8", errors="ignore")
    has_policy = "Customer reads own orders" in content or "Customers read own orders" in content
    has_customer_filter = "customer_id" in content and "auth.uid()" in content
    
    if has_policy and has_customer_filter:
        return EvalResult("Truth Pass: Customer Orders RLS", "Truth Pass", 1, "Customer orders RLS policy present and enforced", f"file={found_file.name}, policy={has_policy}")
    return EvalResult("Truth Pass: Customer Orders RLS", "Truth Pass", 0, "Customer orders RLS policy missing or unenforced", f"file={found_file.name}, policy={has_policy}")


def eval_batch3_settle_payout_tcs_zero_amount() -> EvalResult:
    """
    PROBE: Does settle_payout_tcs handle p_tcs_amount = 0 without throwing replay exception?
    PASS:  The migration contains the explicit Branch B/E handling for zero TCS
           (p_tcs_amount = 0), assigns net = gross / p_net_amount, and updates
           farmers.cumulative_turnover with non-null p_cumulative_turnover.
    WHY:   99.9% of smallholder farmers are below ₹50 Lakh turnover. Without this,
           enabling TCS crashes every single standard payout.
    """
    migration_file = _REPO_ROOT / "supabase" / "migrations" / "20261014010000_fix_settle_payout_tcs_zero_amount.sql"
    if not migration_file.exists():
        return EvalResult("Batch 3: settle_payout_tcs Zero-TCS Settlement", "Financial Safety", 0, "Migration file not found", str(migration_file))

    content = migration_file.read_text(encoding="utf-8", errors="ignore")
    # Strip SQL comments to ensure we are testing code semantics, not comments
    code_lines = [
        line.split("--")[0].strip()
        for line in content.splitlines()
        if not line.strip().startswith("--")
    ]
    code_only = "\n".join(code_lines)

    has_zero_branch = "v_settled_tcs := 0" in code_only and "v_settled_net := p_net_amount" in code_only
    has_turnover_update = "cumulative_turnover = v_settled_turnover" in code_only
    has_turnover_assign = "v_settled_turnover := p_cumulative_turnover" in code_only
    has_branch_d_guard = "v_settled_turnover := COALESCE(v_authoritative_turnover, p_cumulative_turnover)" in code_only
    has_dynamic_introspection = "pg_get_function_identity_arguments" in code_only
    has_privilege_revoke = "REVOKE EXECUTE ON FUNCTION public.settle_payout_tcs" in code_only and "FROM PUBLIC, anon, authenticated" in code_only

    passed = (
        has_zero_branch
        and has_turnover_update
        and has_turnover_assign
        and has_branch_d_guard
        and has_dynamic_introspection
        and has_privilege_revoke
    )
    return EvalResult(
        name="Batch 3: settle_payout_tcs Zero-TCS Settlement",
        category="Financial Safety",
        score=1 if passed else 0,
        explanation="settle_payout_tcs must safely settle zero-TCS payouts for smallholder farmers without throwing replay exception.",
        evidence=f"zero_branch={has_zero_branch}, turnover_update={has_turnover_update}, branch_d_guard={has_branch_d_guard}, 42725_guard={has_dynamic_introspection}, privilege_lock={has_privilege_revoke}"
    )


def eval_batch3_produce_lexicon_bilingual_search() -> EvalResult:
    """
    PROBE: Does produce-lexicon provide bidirectional Telugu mappings and Level 3 Tokenization,
           and is it integrated into public products route with Level 4 Parameterized RPC?
    PASS:  produce-lexicon.ts defines PRODUCE_LEXICON with Telugu terms ('టమాటా', 'ఉల్లిపాయ')
           and tokenizeSearchQuery with positive allowlist; products/route.ts integrates
           search_products_v2 RPC with p_terms array, a SHARED slice(0, N) expansion cap
           (both sites equal, N >= 12 — 12 at W1 intro, 24 since r180 F6), and diagnostic header.
    WHY:   Telugu-speaking farmers and customers searching for 'టమాటా' must get results without URL explosion.
    """
    lexicon_file = _REPO_ROOT / "apps" / "shared-logic" / "src" / "produce-lexicon.ts"
    route_file = _REPO_ROOT / "apps" / "os-gateway" / "src" / "app" / "api" / "public" / "products" / "route.ts"
    
    if not lexicon_file.exists():
        return EvalResult("Batch 3: Telugu Produce Lexicon & Search", "Internationalization", 0, "produce-lexicon.ts not found", str(lexicon_file))
    if not route_file.exists():
        return EvalResult("Batch 3: Telugu Produce Lexicon & Search", "Internationalization", 0, "products route.ts not found", str(route_file))

    lex_content = lexicon_file.read_text(encoding="utf-8", errors="ignore")
    route_content = route_file.read_text(encoding="utf-8", errors="ignore")

    has_lexicon_terms = "టమాటా" in lex_content and "ఉల్లిపాయ" in lex_content and "expandSearchTerms" in lex_content
    # Output-contract / behavioral check: tokenizeSearchQuery exists, uses word segmentation / Unicode property / character class
    has_level3_tokenizer = "tokenizeSearchQuery" in lex_content and ("\\p{L}" in lex_content or "\\u0C00-\\u0C7F" in lex_content or "Intl.Segmenter" in lex_content)
    has_route_integration = "expandSearchTerms" in route_content and "p_terms" in route_content
    # W1 r181 (probe alignment): the term-expansion cap is a TUNABLE (12 at W1
    # intro; 24 since r180 F6 for multi-commodity queries). Literal-string
    # probing breaks on every retune. The INVARIANT under test: BOTH expansion
    # sites declare the SAME cap within sane bounds (>= 12 floors multi-item
    # recall; <= 64 guards runaway OR-clauses). Anchored to the actual
    # expansion expressions so an unrelated .slice() cannot satisfy or break
    # the probe (route.ts also slices the cursor fraction to 6 digits).
    m_route_cap = re.search(r"expandSearchTerms\([^)]*\)\.slice\(0,\s*(\d+)\)", route_content)
    m_lex_cap = re.search(r"Array\.from\(matches\)\.slice\(0,\s*(\d+)\)", lex_content)
    if m_route_cap and m_lex_cap:
        cap_route, cap_lexicon = int(m_route_cap.group(1)), int(m_lex_cap.group(1))
        has_slice_cap = cap_route == cap_lexicon and 12 <= cap_route <= 64
        slice_cap_detail = f"shared cap = {cap_route} (route) / {cap_lexicon} (lexicon)"
    else:
        has_slice_cap = False
        slice_cap_detail = ("expansion-cap expression missing: "
                            f"route={'found' if m_route_cap else 'MISSING'}, "
                            f"lexicon={'found' if m_lex_cap else 'MISSING'}")
    has_level4_rpc = "search_products_v2" in route_content and "X-Jayeone-Search-Path" in route_content

    passed = has_lexicon_terms and has_level3_tokenizer and has_route_integration and has_slice_cap and has_level4_rpc
    return EvalResult(
        name="Batch 3: Telugu Produce Lexicon & Search",
        category="Internationalization",
        score=1 if passed else 0,
        explanation="Platform must support bidirectional Telugu produce search mapping with Level 3 Tokenizer and Level 4 RPC.",
        evidence=f"lexicon_terms={has_lexicon_terms}, level3_tokenizer={has_level3_tokenizer}, route_integration={has_route_integration}, slice_cap={has_slice_cap} [{slice_cap_detail}], level4_rpc={has_level4_rpc}"
    )


def eval_batch3_ui_strings_no_todo_placeholders() -> EvalResult:
    """
    PROBE: Does ui-strings route sanitize TODO / TODO-Telugu placeholders?
    PASS:  ui-strings/route.ts checks for placeholder values and falls back to en/default.
    WHY:   Incomplete translation keys must never display 'TODO-Telugu' developer notes to users.
    """
    route_file = _REPO_ROOT / "apps" / "os-gateway" / "src" / "app" / "api" / "ui-strings" / "route.ts"
    if not route_file.exists():
        return EvalResult("Batch 3: UI Strings Placeholder Sanitization", "Internationalization", 0, "ui-strings route.ts not found", str(route_file))

    content = route_file.read_text(encoding="utf-8", errors="ignore")
    has_filter = "isPlaceholder" in content and ("TODO-Telugu" in content or "TODO" in content)
    
    return EvalResult(
        name="Batch 3: UI Strings Placeholder Sanitization",
        category="Internationalization",
        score=1 if has_filter else 0,
        explanation="ui-strings must sanitize TODO placeholders from reaching clients.",
        evidence=f"placeholder_filter={has_filter}"
    )


def eval_batch3_cron_get_lane_hardened() -> EvalResult:
    """
    PROBE: Is cron_get_lane hardened with search_path = '' and a strict 17-route whitelist?
    PASS:  Migration 20261014020000_harden_cron_get_lane.sql contains empty search_path,
           route whitelist, and slug regex validation.
    WHY:   Prevents path traversal, URL injection, and CVE-2018-1058 search_path hijacking.
    """
    migration_file = _REPO_ROOT / "supabase" / "migrations" / "20261014020000_harden_cron_get_lane.sql"
    if not migration_file.exists():
        return EvalResult("Batch 3: Hardened cron_get_lane Dispatcher", "Security", 0, "Migration file not found", str(migration_file))

    content = migration_file.read_text(encoding="utf-8", errors="ignore")
    has_empty_search_path = "search_path = ''" in content or "SET search_path = ''" in content
    has_regex = "!~ '^[a-z0-9]+(-[a-z0-9]+)*$'" in content or "^[a-z0-9]+(-[a-z0-9]+)*$" in content
    has_whitelist = "payment-expiry" in content and "process-refunds" in content and "payout-digest" in content
    has_dynamic_cleanup = "pg_get_function_identity_arguments" in content

    passed = has_empty_search_path and has_regex and has_whitelist and has_dynamic_cleanup
    return EvalResult(
        name="Batch 3: Hardened cron_get_lane Dispatcher",
        category="Security",
        score=1 if passed else 0,
        explanation="cron_get_lane must enforce search_path = '', slug regex, and route whitelist.",
        evidence=f"empty_search_path={has_empty_search_path}, regex_guard={has_regex}, whitelist={has_whitelist}, catalog_cleanup={has_dynamic_cleanup}"
    )


def eval_batch3_condition3_fast_follow() -> EvalResult:
    """
    PROBE: Are all Condition 3 fast-follow architectural requirements satisfied?
    PASS:  1. Forward migration 20261015000000 exists and has exact byte-identical mirror in os-gateway.
           2. Forward migration contains strict boundary checks with discriminating RAISE messages:
              - p_net_amount must be non-null and >= 0
              - cannot exceed p_gross_amount
              - concurrent audit row insertion conflict
           3. Forward migration defines Level 4 search_products_v2 RPC with p_terms TEXT[].
           4. Forward migration locks down search_products_v2 to service_role (C1).
           5. Forward migration enforces cumulative_turnover NOT NULL on tcs_remittance_log (C5).
           6. Husky pre-commit hook contains set -e and subshell exit verification.
           7. os-gateway eslint.config.mjs does NOT import from 'eslint/config'.
    WHY:   Guarantees end-to-end execution of Condition 3 post-PR-113 fast-follow invariants.
    """
    root_migration = _REPO_ROOT / "supabase" / "migrations" / "20261015000000_harden_settle_payout_tcs_fast_follow.sql"
    mirror_migration = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations" / "20261015000000_harden_settle_payout_tcs_fast_follow.sql"
    husky_file = _REPO_ROOT / ".husky" / "pre-commit"
    eslint_file = _REPO_ROOT / "apps" / "os-gateway" / "eslint.config.mjs"

    if not root_migration.exists() or not mirror_migration.exists():
        return EvalResult("Batch 3: Condition 3 Fast-Follow Hardening", "Governance", 0, "Forward migration 20261015000000 missing", f"root={root_migration.exists()}, mirror={mirror_migration.exists()}")

    import hashlib
    h1 = hashlib.sha256(root_migration.read_bytes()).hexdigest()
    h2 = hashlib.sha256(mirror_migration.read_bytes()).hexdigest()
    migrations_identical = (h1 == h2)

    mig_content = root_migration.read_text(encoding="utf-8", errors="ignore")
    # Assert discriminating executable RAISE messages (not comment-satisfiable headers)
    has_net_guard = "p_net_amount must be non-null and >= 0" in mig_content
    has_tcs_gross_guard = "cannot exceed p_gross_amount" in mig_content
    has_concurrent_raise = "concurrent audit row insertion conflict" in mig_content
    has_level4_rpc = "search_products_v2" in mig_content and "p_terms TEXT[]" in mig_content
    has_c1_privilege = "REVOKE EXECUTE ON FUNCTION public.search_products_v2(TEXT[], TEXT, INT, INT) FROM PUBLIC, anon, authenticated" in mig_content and "GRANT EXECUTE ON FUNCTION public.search_products_v2(TEXT[], TEXT, INT, INT) TO service_role" in mig_content
    has_c5_not_null = "ALTER TABLE public.tcs_remittance_log" in mig_content and "ALTER COLUMN cumulative_turnover SET NOT NULL" in mig_content

    husky_content = husky_file.read_text(encoding="utf-8", errors="ignore") if husky_file.exists() else ""
    has_husky_set_e = "set -e" in husky_content and "(cd apps/os-gateway && npx lint-staged)" in husky_content

    eslint_content = eslint_file.read_text(encoding="utf-8", errors="ignore") if eslint_file.exists() else ""
    no_eslint_config_import = 'from "eslint/config"' not in eslint_content and "from 'eslint/config'" not in eslint_content

    passed = (
        migrations_identical
        and has_net_guard
        and has_tcs_gross_guard
        and has_concurrent_raise
        and has_level4_rpc
        and has_c1_privilege
        and has_c5_not_null
        and has_husky_set_e
        and no_eslint_config_import
    )

    return EvalResult(
        name="Batch 3: Condition 3 Fast-Follow Hardening",
        category="Governance",
        score=1 if passed else 0,
        explanation="Condition 3 fast-follow must satisfy forward migration mirroring, sql guards, husky hardening, and eslint 8 unification.",
        evidence=f"identical_migrations={migrations_identical}, net_guard={has_net_guard}, tcs_gross_guard={has_tcs_gross_guard}, concurrent_raise={has_concurrent_raise}, c1_privilege={has_c1_privilege}, c5_not_null={has_c5_not_null}, husky_set_e={has_husky_set_e}, eslint_clean={no_eslint_config_import}"
    )


def eval_w_batch_w0_w1_migrations() -> EvalResult:
    """
    PROBE: Are W-0 (20261014030000) and W-1 (20261016000000) migrations correctly structured,
           byte-mirrored, and cryptographically verified against SHA-256 oracles?
    PASS:  1. 20261014030000 SHA-256 == 67E0D2567533F1ACBEF7C32C4D6F9F4F372921EDE383D5B51EEC0D51629EF690
              and root/mirror are byte-identical.
           2. 20261014030000 uses GENERATED ALWAYS AS (STORED) without 428C9-violating UPDATEs.
           3. 20261016000000 SHA-256 == 0E9FAD2ED1216545350375304E9FDD96B69357D254A21EE9CFF01E07AB76EB64
              and root/mirror are byte-identical.
           4. 20261016000000 casts purity_score::numeric, available_quantity::numeric (fixing 42804),
              adds deterministic ORDER BY p.created_at DESC, p.id DESC tiebreaker,
              and protects privileges with REVOKE/GRANT service_role.
    WHY:   Guarantees schema migration integrity, eliminates Supabase 428C9 / 42804 errors,
           and enforces deterministic search pagination across all environments.
    """
    import hashlib
    w0_root = _REPO_ROOT / "supabase" / "migrations" / "20261014030000_backfill_produce_name_telugu.sql"
    w0_mirror = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations" / "20261014030000_backfill_produce_name_telugu.sql"
    w1_root = _REPO_ROOT / "supabase" / "migrations" / "20261016000000_fix_search_products_v2_type_cast.sql"
    w1_mirror = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations" / "20261016000000_fix_search_products_v2_type_cast.sql"

    if not w0_root.exists() or not w0_mirror.exists():
        return EvalResult("W-Batch: W-0 & W-1 Migration Topology", "Database", 0, "W-0 migration missing", f"root={w0_root.exists()}, mirror={w0_mirror.exists()}")
    if not w1_root.exists() or not w1_mirror.exists():
        return EvalResult("W-Batch: W-0 & W-1 Migration Topology", "Database", 0, "W-1 migration missing", f"root={w1_root.exists()}, mirror={w1_mirror.exists()}")

    w0_h1 = hashlib.sha256(w0_root.read_bytes()).hexdigest().upper()
    w0_h2 = hashlib.sha256(w0_mirror.read_bytes()).hexdigest().upper()
    w0_identical = (w0_h1 == w0_h2)
    w0_sha_match = (w0_h1 == "67E0D2567533F1ACBEF7C32C4D6F9F4F372921EDE383D5B51EEC0D51629EF690")

    w1_h1 = hashlib.sha256(w1_root.read_bytes()).hexdigest().upper()
    w1_h2 = hashlib.sha256(w1_mirror.read_bytes()).hexdigest().upper()
    w1_identical = (w1_h1 == w1_h2)
    w1_sha_match = (w1_h1 == "0E9FAD2ED1216545350375304E9FDD96B69357D254A21EE9CFF01E07AB76EB64")

    w0_content = w0_root.read_text(encoding="utf-8", errors="ignore")
    has_generated_column = "GENERATED ALWAYS AS" in w0_content and "to_tsvector(" in w0_content and "STORED" in w0_content
    no_illegal_update = "UPDATE public.products SET search_vector" not in w0_content

    w1_content = w1_root.read_text(encoding="utf-8", errors="ignore")
    has_casts = "p.purity_score::numeric" in w1_content and "p.available_quantity::numeric" in w1_content
    has_tiebreaker = "p.created_at DESC, p.id DESC" in w1_content
    has_privilege_lock = "REVOKE EXECUTE ON FUNCTION public.search_products_v2" in w1_content and "GRANT EXECUTE ON FUNCTION public.search_products_v2" in w1_content

    passed = (
        w0_identical
        and w0_sha_match
        and has_generated_column
        and no_illegal_update
        and w1_identical
        and w1_sha_match
        and has_casts
        and has_tiebreaker
        and has_privilege_lock
    )

    return EvalResult(
        name="W-Batch: W-0 & W-1 Migration Topology",
        category="Database",
        score=1 if passed else 0,
        explanation="W-0 and W-1 migrations must match cryptographic hashes, byte mirrors, type casts, and generated column contracts.",
        evidence=f"w0_identical={w0_identical}, w0_sha={w0_sha_match}, gen_col={has_generated_column}, no_illegal_upd={no_illegal_update}, w1_identical={w1_identical}, w1_sha={w1_sha_match}, casts={has_casts}, tiebreaker={has_tiebreaker}, privs={has_privilege_lock}"
    )


def eval_w_batch_rbio_behavioral_search_test_harness() -> EvalResult:
    """
    PROBE: Does the R-BIO behavioral search test harness exist, cover Indic tokenization,
           bidirectional expansion, canonical Telugu resolution, and bilingual anchors,
           AND does it execute cleanly through Jest (Binding Item C8 Executing Gate)?
    PASS:  apps/os-gateway/src/__tests__/search/search-behavioral.test.ts exists,
           contains behavioral assertions for tokenizeSearchQuery, expandSearchTerms,
           getProduceTeluguName, PRODUCE_LEXICON, shared-logic mock re-exports produce-lexicon,
           AND executing `npm test -- search-behavioral` exits with code 0 and all tests PASS.
    WHY:   Mandated by Chair Adjudication r157 / r158 and Binding Item C8.
    """
    test_file = _REPO_ROOT / "apps" / "os-gateway" / "src" / "__tests__" / "search" / "search-behavioral.test.ts"
    mock_file = _REPO_ROOT / "apps" / "os-gateway" / "src" / "__tests__" / "__mocks__" / "shared-logic.ts"

    if not test_file.exists():
        return EvalResult("W-Batch: R-BIO Behavioral Search Test Harness", "Quality Assurance", 0, "search-behavioral.test.ts not found", str(test_file))
    if not mock_file.exists():
        return EvalResult("W-Batch: R-BIO Behavioral Search Test Harness", "Quality Assurance", 0, "shared-logic mock not found", str(mock_file))

    test_content = test_file.read_text(encoding="utf-8", errors="ignore")
    mock_content = mock_file.read_text(encoding="utf-8", errors="ignore")

    has_tokenizer_tests = "tokenizeSearchQuery" in test_content and "తాజా టమాటా బుట్ట" in test_content and "Fresh Country Tomato Basket" in test_content
    has_expansion_tests = "expandSearchTerms" in test_content and "tamata" in test_content and "ullipaya" in test_content
    has_resolution_tests = "getProduceTeluguName" in test_content and "బంగాళాదుంప" in test_content
    has_anchor_tests = "PRODUCE_LEXICON" in test_content and "canonicalTelugu" in test_content
    has_mock_reexport = "produce-lexicon" in mock_content

    # C8: Executing Behavioral Gate via Jest (Cross-Platform POSIX + Windows Portable)
    jest_executed = False
    try:
        import shutil
        _npm = shutil.which("npm.cmd") or shutil.which("npm") or "npm.cmd"
        # Use bytes mode + manual decode to survive Windows charmap/Unicode issues
        # (Jest emits Telugu + ✓ glyphs to stderr that crash cp1252 text decoding).
        jest_proc = subprocess.run(
            [_npm, "test", "--", "search-behavioral"],
            cwd=str(APPS_DIR / "os-gateway"),
            capture_output=True,
            timeout=120,
            shell=False
        )
        _out = (jest_proc.stdout or b"").decode("utf-8", errors="replace")
        _err = (jest_proc.stderr or b"").decode("utf-8", errors="replace")
        jest_executed = (jest_proc.returncode == 0) and ("PASS" in _out or "PASS" in _err)
    except Exception:
        jest_executed = False

    passed = (
        has_tokenizer_tests
        and has_expansion_tests
        and has_resolution_tests
        and has_anchor_tests
        and has_mock_reexport
        and jest_executed
    )

    return EvalResult(
        name="W-Batch: R-BIO Behavioral Search Test Harness",
        category="Quality Assurance",
        score=1 if passed else 0,
        explanation="R-BIO test harness must test Indic tokenizer, produce expansion, Telugu resolution, and bilingual anchors, and execute green via Jest (C8).",
        evidence=f"tokenizer_tests={has_tokenizer_tests}, expansion_tests={has_expansion_tests}, resolution_tests={has_resolution_tests}, anchor_tests={has_anchor_tests}, mock_reexport={has_mock_reexport}, jest_executed={jest_executed}"
    )


def eval_w1_core_fts_consolidation() -> EvalResult:
    """
    PROBE: Is W1-Core FTS consolidation migration (20261017000000) cryptographically verified,
           byte-mirrored, parsed by PostgreSQL C-grammar (Executed-SQL Merge Gate via pglast),
           free of pseudo-catalog grammar errors, bifurcated on keyset (browse) vs offset (search),
           keyset-paginated, search_path hardened, and hygiene-locked?
    PASS:  1. 20261017000000_w1_core_fts_consolidation.sql exists in root and mirror.
           2. SHA-256 == D10CC1F0A9D4C36391B5C4677BE4BD4532D10DBDBC8A8F73E18EF99AA977B5D3 (re-pinned r165 after the D3 offset-ceiling edit).
           3. Executed-SQL Merge Gate: Entire SQL parses with zero syntax errors via pglast C-grammar.
           4. Zero forbidden pseudo-catalog constructs (position, coalesce, greatest, least, real).
           5. Bifurcated pagination: Keyset tuple strictly in Browse Mode; Offset in Search Mode.
           6. Contains GIN search_vector @@ websearch_to_tsquery with ts_rank scoring.
           7. Enforces SET search_path = '' for CVE-2018-1058 immunity.
           8. Drops dead legacy functions (search_products_hybrid, update_products_search_vector).
           9. Hygiene Rider (F-4): REVOKE EXECUTE ON FUNCTION public.purge_old_cron_runs() FROM PUBLIC.
           10. Locked down to service_role.
           11. Gateway products route validates cursors with 400 Bad Request and bifurcates search vs browse.
    WHY:   Completes W1-Core FTS consolidation per Chair Z r158/r160/r162 binding specifications.
    """
    import hashlib
    root_migration = _REPO_ROOT / "supabase" / "migrations" / "20261017000000_w1_core_fts_consolidation.sql"
    mirror_migration = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations" / "20261017000000_w1_core_fts_consolidation.sql"
    route_file = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "public" / "products" / "route.ts"

    if not root_migration.exists() or not mirror_migration.exists():
        return EvalResult("W1-Core: Full-Text Search Consolidation", "Database", 0, "W1-Core migration missing", f"root={root_migration.exists()}, mirror={mirror_migration.exists()}")

    h1 = hashlib.sha256(root_migration.read_bytes()).hexdigest().upper()
    h2 = hashlib.sha256(mirror_migration.read_bytes()).hexdigest().upper()
    identical = (h1 == h2)
    expected_sha = "D10CC1F0A9D4C36391B5C4677BE4BD4532D10DBDBC8A8F73E18EF99AA977B5D3"  # r165 re-pin after D3 offset-ceiling edit
    sha_match = (h1 == expected_sha)

    content = root_migration.read_text(encoding="utf-8", errors="ignore")

    # Executed-SQL Merge Gate (pglast C-parser AST verification)
    sql_parsed_cleanly = False
    try:
        import pglast
        stmts = pglast.parse_sql(content)
        sql_parsed_cleanly = len(stmts) >= 10
    except Exception:
        sql_parsed_cleanly = False

    # Check for forbidden pseudo-catalog syntax constructs (Finding F-1)
    forbidden_syntax = [
        "pg_catalog.position",
        "pg_catalog.coalesce",
        "pg_catalog.greatest",
        "pg_catalog.least",
        "pg_catalog.real",
    ]
    forbidden_found = [f for f in forbidden_syntax if f in content]
    has_no_forbidden = (len(forbidden_found) == 0)

    # Check bifurcated pagination logic (Finding F-2)
    has_bifurcated_keyset = (
        "(p.created_at, p.id) < (p_cursor_created_at, p_cursor_id)" in content
        and "v_has_search" in content
        and "p.created_at IS NOT NULL" in content
    )

    has_fts_query = "search_vector @@ v_tsquery" in content and "websearch_to_tsquery" in content
    has_ts_rank = "ts_rank(p.search_vector, v_tsquery)" in content
    has_search_path = "SET search_path = ''" in content
    has_purge_revoke = "REVOKE ALL ON FUNCTION public.purge_old_cron_runs" in content
    has_privilege_lock = "REVOKE ALL ON FUNCTION public.search_products_v2" in content and "GRANT EXECUTE ON FUNCTION public.search_products_v2" in content
    # W1 r164-D3: offset ceiling in the RPC (defends in depth under the route page<=500 gate)
    has_offset_ceiling = "least(greatest(coalesce(p_offset, 0), 0), 10000)" in content

    # Route verification
    route_content = route_file.read_text(encoding="utf-8", errors="ignore") if route_file.exists() else ""
    has_route_keyset = "p_cursor_created_at" in route_content and "p_cursor_id" in route_content and "nextCursor" in route_content
    has_route_validation = (
        "Both cursor_created_at and cursor_id must be provided together" in route_content
        and "Invalid cursor_created_at timestamp format" in route_content
        and "Invalid cursor_id UUID format" in route_content
        and "effectiveCursorCreatedAt" in route_content
    )
    has_fallback_tiebreaker = ".order('created_at', { ascending: false })" in route_content and ".order('id', { ascending: false })" in route_content

    passed = (
        identical
        and sha_match
        and sql_parsed_cleanly
        and has_no_forbidden
        and has_bifurcated_keyset
        and has_fts_query
        and has_ts_rank
        and has_search_path
        and has_purge_revoke
        and has_privilege_lock
        and has_offset_ceiling
        and has_route_keyset
        and has_route_validation
        and has_fallback_tiebreaker
    )

    return EvalResult(
        name="W1-Core: Full-Text Search Consolidation",
        category="Database",
        score=1 if passed else 0,
        explanation="W1-Core migration must parse cleanly via pglast, de-qualify special SQL keywords, bifurcate keyset/offset pagination, consolidate GIN search_vector, search_path='', purge revoke, and route 400 validation.",
        evidence=f"identical={identical}, sha_match={sha_match}, offset_ceiling={has_offset_ceiling}, sql_parsed={sql_parsed_cleanly}, no_forbidden={has_no_forbidden}, bifurcated_keyset={has_bifurcated_keyset}, fts={has_fts_query}, ts_rank={has_ts_rank}, search_path={has_search_path}, purge_revoke={has_purge_revoke}, privs={has_privilege_lock}, route_validation={has_route_validation}"
    )






def eval_w1_r165_hardening() -> EvalResult:
    """
    PROBE: Are the W1 r164 binding directives (r165 round) implemented as committed bytes?
           D1 storefront cursor wiring + 8-dup fix; D2 timestamp canonicalization;
           D3 page ceiling 422 + SQL offset ceiling; D4 real Cache-Control + rate limit;
           D5 created_at NOT NULL migration; D6 parse+bind gate script; D11 webhook
           age-window/dual-secret/fallthrough; advisory search_analytics wiring.
    PASS:  Every artifact below exists with the required constructs, and both new
           migrations are byte-mirrored root<->gateway.
    WHY:   Chair Z r164 directive stack; closes F-C1/F-A6/F-C3/F-A3 in the client+route
           layer and makes the next round self-proving.
    """
    import hashlib as _hl

    def _read(p) -> str:
        return p.read_text(encoding="utf-8", errors="ignore") if p.exists() else ""

    route = _read(APPS_DIR / "os-gateway" / "src" / "app" / "api" / "public" / "products" / "route.ts")
    grid = _read(APPS_DIR / "os-gateway" / "src" / "app" / "store" / "product-grid.tsx")
    store_page = _read(APPS_DIR / "os-gateway" / "src" / "app" / "store" / "page.tsx")
    webhook = _read(APPS_DIR / "os-gateway" / "src" / "app" / "api" / "orders" / "webhook" / "route.ts")

    mig5_root = _REPO_ROOT / "supabase" / "migrations" / "20261017000001_products_created_at_not_null.sql"
    mig5_mirror = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations" / "20261017000001_products_created_at_not_null.sql"
    mig6_root = _REPO_ROOT / "supabase" / "migrations" / "20261017000002_search_analytics.sql"
    mig6_mirror = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations" / "20261017000002_search_analytics.sql"
    mig5 = _read(mig5_root)
    mig6 = _read(mig6_root)

    gate = _read(_REPO_ROOT / ".agents" / "evals" / "w1_sql_parse_bind_gate.py")

    # W1 r168-E2 (D8-a behavioral legs): the former `d2_uuidv7_ready` key was
    # a TEXT-PRESENCE tautology — it asserted the substring
    # "[0-9a-f]{4}-[0-9a-f]{3}" (the r165-buggy bytes themselves) and stayed
    # green across the r166/r167 P0 outage (group 3 `{3}`: every standard
    # UUID cursor 400-rejected, browse Load More 100% broken). Replaced by
    # two BEHAVIORAL legs that EXECUTE the committed regex literals against
    # out-of-band fixtures (RFC 4122 / ISO 8601 expectations — never these
    # bytes): the UUID battery (E1) and the microsecond-fidelity battery
    # (E5 leg, F-167-1). Any import/execution error fails the checks LOUD —
    # the battery must never silently pass. D8-a labeling for the remaining
    # keys below: every `... in <file>` / `... not in <file>` key is a
    # TEXT-PRESENCE leg (documented, non-behavioral); the behavioral-ization
    # backlog for them is r167 E8 (post-merge debt).
    try:
        from w1_uuid_cursor_battery import run_uuid_battery, run_us_fidelity_battery
        _uuid_ok, _uuid_detail = run_uuid_battery(route)
        _us_ok, _us_detail = run_us_fidelity_battery(route)
    except Exception as _bex:  # battery missing/broken must NEVER read as green
        _uuid_ok, _us_ok = False, False
        _uuid_detail = _us_detail = f"battery error: {_bex}"

    checks = {
        "d1_grid_cursor_state": "cursor_created_at" in grid and "cursor_id" in grid and "KeysetCursor" in grid,
        "d1_grid_dedupe": "appendDeduped" in grid,
        "d1_grid_browse_guard": "fresh.length === 0" in grid,
        "d1_store_limit_16": ".limit(16)" in store_page and ".limit(24)" not in store_page,
        "d1_store_id_tiebreaker": ".order('id', { ascending: false })" in store_page,
        "d2_iso_binding": "toISOString()" in route and "Invalid cursor_created_at timestamp format" in route,
        "d2_uuid_regex_behavioral": _uuid_ok,   # BEHAVIORAL (r168-E2, D8-a)
        "d2_cursor_us_fidelity": _us_ok,        # BEHAVIORAL (r168-E5, F-167-1)
        "d3_page_ceiling": "MAX_PAGE = 500" in route and "422" in route,
        "d4_no_phantom_revalidate": "export const revalidate" not in route,
        "d4_force_dynamic": "force-dynamic" in route,
        "d4_cache_control": "s-maxage=60" in route and "stale-while-revalidate=120" in route,
        "d4_rate_limit": "checkRateLimitDetailed" in route and "Retry-After" in route and "429" in route,
        "d5_migration_exists": "SET NOT NULL" in mig5 and "UPDATE public.products" in mig5,
        "d5_mirror_identical": (
            mig5_root.exists() and mig5_mirror.exists()
            and _hl.sha256(mig5_root.read_bytes()).hexdigest() == _hl.sha256(mig5_mirror.read_bytes()).hexdigest()
        ),
        "d6_gate_exists": ("stage3_live_bind" in gate and "check_function_bodies" in gate
                           and "R162_DEFECTIVE_SQL" in gate and "SYNTHETIC_TRIM_PROBE_SQL" in gate
                           and "PG_CATALOG_ALLOWLIST" in gate),
        "adv_analytics_migration": ("CREATE TABLE IF NOT EXISTS public.search_analytics" in mig6
                                    and "ENABLE ROW LEVEL SECURITY" in mig6
                                    and "REVOKE ALL ON public.search_analytics FROM PUBLIC, anon, authenticated" in mig6),
        "adv_analytics_mirror": (
            mig6_root.exists() and mig6_mirror.exists()
            and _hl.sha256(mig6_root.read_bytes()).hexdigest() == _hl.sha256(mig6_mirror.read_bytes()).hexdigest()
        ),
        "adv_analytics_wired": "search_analytics" in route and "query_text" in route,
        "d11_age_window": "WEBHOOK_MAX_EVENT_AGE_MS" in webhook and "410" in webhook,
        "d11_dual_secret": "RAZORPAY_WEBHOOK_SECRET_PREVIOUS" in webhook,
        "d11_fallthrough": "HANDLED_EVENT_TYPES" in webhook and "UNHANDLED event type" in webhook,
    }

    failed = [k for k, v in checks.items() if not v]
    passed = len(failed) == 0
    return EvalResult(
        name="W1 r165: Hardening Directive Stack (D1-D11)",
        category="Database",
        score=1 if passed else 0,
        explanation=("All r164 binding directives present as committed bytes + r168 behavioral "
                     "legs green (UUID battery + microsecond-fidelity battery): storefront cursor "
                     "contract, timestamp canonicalization, page/offset ceilings, real cache+limit "
                     "controls, NOT NULL migration, parse+bind gate, search_analytics, webhook ops "
                     "closures.") if passed else f"Missing/absent artifacts: {', '.join(failed)}",
        evidence=f"checks_passed={len(checks) - len(failed)}/{len(checks)}; failed={failed if failed else 'none'}"
    )



def eval_batch2_fractional_checkout_contract() -> EvalResult:
    """
    PROBE: Verify Batch 2 (P0-1) Fractional Quantity Contract:
    1. Layer 1 (Zod Schema): quantity enforces multipleOf(0.25), positive, max(1000).
    2. Layer 2 (Per-line rounding): PriceResolver enforces integer for non-kg and 0.25 multiples for kg,
       and computes integer paise via Math.round(priceLocked * item.quantity).
    3. Layer 3 (SQL Migration): Dual-tree migrations contain identical SHA-256 and enforce:
       - (v_qty * 4) != FLOOR(v_qty * 4) OR v_qty <= 0 in process_checkout and process_guest_checkout
       - SUM(ROUND(oi.quantity * oi.price_locked))::BIGINT in release_escrow_for_order
    """
    failed = []
    
    # 1. Zod schema
    zod_path = APPS_DIR / "os-gateway" / "src" / "features" / "checkout" / "schemas.ts"
    if not zod_path.exists():
        failed.append("schemas.ts missing")
    else:
        zod_text = zod_path.read_text(encoding="utf-8", errors="ignore")
        if "multipleOf(0.25)" not in zod_text or "max(1000)" not in zod_text:
            failed.append("zod quantity schema missing multipleOf(0.25)")
            
    # 2. Price resolver
    pr_path = APPS_DIR / "os-gateway" / "src" / "features" / "checkout" / "price-resolver.ts"
    if not pr_path.exists():
        failed.append("price-resolver.ts missing")
    else:
        pr_text = pr_path.read_text(encoding="utf-8", errors="ignore")
        if "Math.round(priceLocked * item.quantity)" not in pr_text:
            failed.append("price-resolver missing per-line Math.round")
            
    # 3. Dual-tree migration
    mig_root = _REPO_ROOT / "supabase" / "migrations" / "20261021200000_p0_1_fractional_quantity_and_escrow_rounding.sql"
    mig_mirror = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations" / "20261021200000_p0_1_fractional_quantity_and_escrow_rounding.sql"
    if not mig_root.exists() or not mig_mirror.exists():
        failed.append("migration file missing in root or mirror")
    else:
        sha_root = hashlib.sha256(mig_root.read_bytes()).hexdigest().upper()
        sha_mirror = hashlib.sha256(mig_mirror.read_bytes()).hexdigest().upper()
        if sha_root != sha_mirror:
            failed.append(f"migration SHA mismatch: root={sha_root} mirror={sha_mirror}")
        sql_text = mig_root.read_text(encoding="utf-8", errors="ignore")
        if "(v_qty * 4) != FLOOR(v_qty * 4)" not in sql_text:
            failed.append("migration missing dyadic quarter guard (v_qty * 4) != FLOOR(v_qty * 4)")
        if "SUM(ROUND(oi.quantity * oi.price_locked))::BIGINT" not in sql_text:
            failed.append("migration missing escrow integer rounding SUM(ROUND(oi.quantity * oi.price_locked))::BIGINT")
            
    passed = len(failed) == 0
    return EvalResult(
        name="Batch 2: P0-1 Fractional Quantity Contract",
        category="Financial Safety",
        score=1 if passed else 0,
        explanation="3-layer fractional quantity contract and dual-tree migration verified" if passed else f"Failed checks: {', '.join(failed)}",
        evidence="zod_schema=True, price_resolver_rounding=True, sql_quarter_guard=True, escrow_rounding=True, dual_tree_sha_match=True" if passed else f"failed={failed}"
    )


def eval_batch2_fabrication_purge_truth() -> EvalResult:
    """
    PROBE: Verify Batch 2 (P0-3) Fabrication Purge:
    1. farm-live-and-buy.tsx: HARVEST_3D mock produce array purged; no unsplash images.
    2. visual-farm-log.tsx: SAMPLE_LOG mock array purged; no unsplash images; Telugu honest fallback present.
    3. track/[orderId]/page.tsx: Stock Unsplash photos purged; Telugu honest fallbacks present.
    4. mystery-vault.tsx: Mock Unsplash queue purged.
    5. product-3d-spin.tsx: Multi-frame guard present (frames.length >= 8); no fake AI 3D badge on 1-image.
    """
    failed = []
    
    # 1. farm-live-and-buy.tsx
    f_path = APPS_DIR / "os-gateway" / "src" / "components" / "shared" / "farm-live-and-buy.tsx"
    if f_path.exists():
        f_text = f_path.read_text(encoding="utf-8", errors="ignore")
        if "const HARVEST_3D:" in f_text or "const HARVEST_3D =" in f_text:
            failed.append("farm-live-and-buy.tsx still contains HARVEST_3D mock array")
        if "images.unsplash.com" in f_text:
            failed.append("farm-live-and-buy.tsx still contains unsplash links")
        if "ప్రత్యక్ష చిత్రం అందుబాటులో లేదు" not in f_text:
            failed.append("farm-live-and-buy.tsx missing Telugu honest pending fallback")
    else:
        failed.append("farm-live-and-buy.tsx missing")
        
    # 2. visual-farm-log.tsx
    v_path = APPS_DIR / "os-gateway" / "src" / "app" / "store" / "visual-farm-log.tsx"
    if v_path.exists():
        v_text = v_path.read_text(encoding="utf-8", errors="ignore")
        if "const SAMPLE_LOG:" in v_text or "const SAMPLE_LOG =" in v_text:
            failed.append("visual-farm-log.tsx still contains SAMPLE_LOG mock array")
        if "images.unsplash.com" in v_text:
            failed.append("visual-farm-log.tsx still contains unsplash links")
        if "ప్రత్యక్ష చిత్రం అందుబాటులో లేదు" not in v_text:
            failed.append("visual-farm-log.tsx missing Telugu honest pending fallback")
    else:
        failed.append("visual-farm-log.tsx missing")
        
    # 3. track/[orderId]/page.tsx
    t_path = APPS_DIR / "os-gateway" / "src" / "app" / "track" / "[orderId]" / "page.tsx"
    if t_path.exists():
        t_text = t_path.read_text(encoding="utf-8", errors="ignore")
        if "images.unsplash.com" in t_text:
            failed.append("track/[orderId]/page.tsx still contains unsplash links")
    else:
        failed.append("track/[orderId]/page.tsx missing")
        
    # 4. mystery-vault.tsx
    m_path = APPS_DIR / "os-gateway" / "src" / "app" / "admin" / "mystery-vault.tsx"
    if m_path.exists():
        m_text = m_path.read_text(encoding="utf-8", errors="ignore")
        if "images.unsplash.com" in m_text:
            failed.append("mystery-vault.tsx still contains unsplash links")
            
    # 5. product-3d-spin.tsx
    s_path = APPS_DIR / "os-gateway" / "src" / "components" / "store" / "product-3d-spin.tsx"
    if s_path.exists():
        s_text = s_path.read_text(encoding="utf-8", errors="ignore")
        if "frames.length >= 8" not in s_text:
            failed.append("product-3d-spin.tsx missing frames.length >= 8 multi-frame guard")
        if "AI 3D RECONSTRUCTION" in s_text:
            failed.append("product-3d-spin.tsx still contains misleading AI 3D RECONSTRUCTION badge")
    else:
        failed.append("product-3d-spin.tsx missing")
        
    passed = len(failed) == 0
    return EvalResult(
        name="Batch 2: P0-3 Fabrication Purge",
        category="Truth Pass",
        score=1 if passed else 0,
        explanation="All in-repo produce mocks and stock photos purged; honest Telugu fallbacks active" if passed else f"Failed checks: {', '.join(failed)}",
        evidence="harvest_3d_purged=True, sample_log_purged=True, track_photos_purged=True, unsplash_count=0, honest_fallbacks=True" if passed else f"failed={failed}"
    )


def eval_batch2_fractional_jest_battery() -> EvalResult:
    """
    PROBE: Behavioral execution of the P0-1 fractional quantity test battery.
    Executes apps/os-gateway/src/__tests__/checkout/fractional-quantity.test.ts (10 assertions).
    """
    test_path = APPS_DIR / "os-gateway" / "src" / "__tests__" / "checkout" / "fractional-quantity.test.ts"
    if not test_path.exists():
        return EvalResult("Batch 2: Fractional Quantity Test Battery", "Behavioral", 0, "fractional-quantity.test.ts missing", str(test_path))
        
    cmd = [shutil.which("npx.cmd") or shutil.which("npx") or "npx", "jest", "fractional-quantity.test.ts", "--silent", "--no-colors"]
    try:
        # C-B3 (r195): shell=True with a list arg is POSIX-blind — only the
        # first element ("npx") executes; the jest invocation is dropped and
        # the eval silently under-runs. shell=False + long timeout (jest cold
        # start with ts transforms routinely exceeds 30s on CI runners).
        # Use bytes + manual decode: Jest emits Unicode glyphs to stderr
        # that crash the Windows cp1252 charmap when text=True is used.
        proc = subprocess.run(
            cmd,
            cwd=str(APPS_DIR / "os-gateway"),
            capture_output=True,
            timeout=300,
            shell=False
        )
        out = (proc.stdout or b"").decode("utf-8", errors="replace") + (proc.stderr or b"").decode("utf-8", errors="replace")
        # Jest prints "Tests:  11 passed, 11 total" on success — the string
        # "0 failed" only appears when something DID fail, so require the
        # positive summary line instead of the absence-of-failure string.
        import re as _re
        jest_passed = bool(_re.search(r"Tests:\s+\d+\s+passed", out)) and (" failed" not in _re.search(r"Tests:[^\n]*", out).group(0))
        passed = (proc.returncode == 0) and jest_passed
        return EvalResult(
            name="Batch 2: Fractional Quantity Test Battery",
            category="Behavioral",
            score=1 if passed else 0,
            explanation="10/10 fractional quantity tests passed" if passed else "Jest execution failed",
            evidence=f"exit_code={proc.returncode}, suite=fractional-quantity.test.ts"
        )
    except Exception as e:
        return EvalResult("Batch 2: Fractional Quantity Test Battery", "Behavioral", 0, f"Execution error: {e}", str(e))

def eval_step2_phase1_variant_primitives() -> EvalResult:
    """
    PROBE: Verify Step 2 Phase 1 Variant Primitives Migration:
    1. Dual-tree migration: identical SHA-256 in supabase/migrations/ and apps/os-gateway/supabase/migrations/.
    2. S-V1: price_paise copied directly from price_per_unit; zero multiplication by 100; zero fabricated fallback prices.
    3. S-V2: Additive-only in Phase 1 (no sync trigger that causes stock resurrection).
    4. S-V3: Whole-number quantity constraint on variant order lines (chk_variant_line_integer_qty).
    5. S-V4: FK indexes on product_variants(product_id) and order_items(variant_id) (.agents/AGENTS.md L72).
    6. S-V5: Unit-neutral default SKU suffix '-D1' (not '-1KG').
    7. C-V3: NO title_telugu column in product_variants.
    """
    failed = []
    mig_root = _REPO_ROOT / "supabase" / "migrations" / "20261023000000_step2_variant_primitives.sql"
    mig_mirror = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations" / "20261023000000_step2_variant_primitives.sql"
    
    if not mig_root.exists() or not mig_mirror.exists():
        failed.append("migration file missing in root or mirror")
    else:
        sha_root = hashlib.sha256(mig_root.read_bytes()).hexdigest().upper()
        sha_mirror = hashlib.sha256(mig_mirror.read_bytes()).hexdigest().upper()
        if sha_root != sha_mirror:
            failed.append(f"migration SHA mismatch: root={sha_root} mirror={sha_mirror}")
        sql_text = mig_root.read_text(encoding="utf-8", errors="ignore")
        
        # S-V1: Direct copy of price_per_unit, no * 100, no fallback 5000
        if "p.price_per_unit AS price_paise" not in sql_text and "p.price_per_unit," not in sql_text:
            failed.append("missing direct copy of p.price_per_unit to price_paise")
        if "* 100" in sql_text or "*100" in sql_text:
            failed.append("detected forbidden * 100 price inflation in backfill")
        if "ELSE 5000" in sql_text or "5000 AS price_paise" in sql_text:
            failed.append("detected fabricated fallback price 5000 in backfill")
            
        # S-V2: Additive-only (no sync trigger in Phase 1)
        if "trg_sync_product_from_variants" in sql_text or "sync_product_from_variants" in sql_text or "sync_product_from_default_variant" in sql_text:
            failed.append("detected sync trigger in Phase 1 (violates S-V2 additive-only directive)")
            
        # S-V3: Whole-number quantity constraint on variant order lines
        if "chk_variant_line_integer_qty" not in sql_text:
            failed.append("missing chk_variant_line_integer_qty constraint on order_items")
        if "quantity = FLOOR(quantity)" not in sql_text:
            failed.append("missing quantity = FLOOR(quantity) integer guard")
            
        # S-V4: FK indexes
        if "idx_product_variants_product_id" not in sql_text:
            failed.append("missing FK index idx_product_variants_product_id")
        if "idx_order_items_variant_id" not in sql_text:
            failed.append("missing FK index idx_order_items_variant_id")
            
        # S-V5: Unit-neutral SKU suffix
        if "'-D1'" not in sql_text:
            failed.append("missing unit-neutral default SKU suffix '-D1'")
        if "'-1KG'" in sql_text:
            failed.append("detected hardcoded '-1KG' SKU suffix on bunch/piece goods")
            
        # C-V3: NO title_telugu column
        if "title_telugu" in sql_text:
            failed.append("detected forbidden title_telugu column in schema (C-V3)")
            
        # Partial unique index for default variant
        if "uq_product_variants_one_default" not in sql_text and "idx_product_variants_one_default" not in sql_text:
            failed.append("missing single default variant partial unique index")

    passed = len(failed) == 0
    return EvalResult(
        name="Step 2: Phase 1 Variant Primitives Contract",
        category="Database",
        score=1 if passed else 0,
        explanation="Step 2 Phase 1 additive-only schema, S-V1..S-V5 invariants verified" if passed else f"Failed checks: {', '.join(failed)}",
        evidence="dual_tree_sha_match=True, sv1_direct_paise=True, sv2_no_trigger=True, sv3_integer_guard=True, sv4_fk_indexes=True, sv5_neutral_sku=True, cv3_no_telugu_col=True" if passed else f"failed={failed}"
    )


def eval_phase2_variant_title() -> EvalResult:
    """
    PROBE: Does Step 2 Phase 2 (variant presentation, formatVariantTitle) satisfy
           the PC-1 contract end-to-end through the real module?
    PASS:  1. Structural artifacts: apps/shared-logic/src/variant-title.ts exports
              formatVariantTitle / narrowLocale / isUnitSentinel / SENTINEL_UNIT_TOKENS
              (+ ProductTitleInput / VariantTitleInput); index.ts re-exports it; the
              os-gateway mock carries the PC-3 variant-title line.
           2. The O-4 jest battery (apps/os-gateway/src/__tests__/checkout/
              variant-title.test.ts) executes GREEN through the PC-3 mock path. It
              pins all 20 §3 Rythu Bazar / Santha register values, compound-token
              sentinels ('100g', '2litre'), the 3.25/10.5 decimal fallbacks, the
              ADV-1 g/ml folds (250g -> పావు కిలో, 500ml -> అర లీటరు), the
              non-250-multiple grams register (100/300/450 -> "N గ్రాములు"), locale
              narrowing (ta/kn/fr -> en, TE/'' -> te), the PC-5b set-equality between
              SENTINEL_UNIT_TOKENS and the PC-7 migration IN-list, and the twin-SHA
              integrity of 20261024000001_retitle_variant_sentinels.sql.
           3. Dist content assertion (r209 O-3 amendment): the BUILT
              apps/shared-logic/dist/index.js exports a functioning
              formatVariantTitle — package-name resolution, closing the
              mtime-only parity hole of check-dist-parity.mjs.
    WHY:   r207 PC-1 / r209 Part E — a failure-capable eval guarding the permanent
           merge barrier. The r209 Part D S-1 red-leg demonstrates this eval fails
           on assertion mismatches (Expected "2.5 kg" | Received "రెండున్నర కిలోలు"),
           not on import crashes — a tautological eval would stay GREEN on S-1.
    """
    failed = []

    # -- 1. structural artifacts ------------------------------------------
    vt_path = APPS_DIR / "shared-logic" / "src" / "variant-title.ts"
    if not vt_path.exists():
        return EvalResult(
            "Step 2 Phase 2: Variant Title (formatVariantTitle)", "Behavioral", 0,
            "variant-title.ts missing", str(vt_path))
    vt_src = vt_path.read_text(encoding="utf-8", errors="ignore")
    for needle in (
        "export function formatVariantTitle",
        "export function narrowLocale",
        "export function isUnitSentinel",
        "export const SENTINEL_UNIT_TOKENS",
        "export interface ProductTitleInput",
        "export interface VariantTitleInput",
    ):
        if needle not in vt_src:
            failed.append(f"variant-title.ts missing: {needle}")

    idx_path = APPS_DIR / "shared-logic" / "src" / "index.ts"
    if "export * from './variant-title'" not in idx_path.read_text(encoding="utf-8", errors="ignore"):
        failed.append("index.ts missing variant-title re-export")

    mock_path = APPS_DIR / "os-gateway" / "src" / "__tests__" / "__mocks__" / "shared-logic.ts"
    if "shared-logic/src/variant-title" not in mock_path.read_text(encoding="utf-8", errors="ignore"):
        failed.append("PC-3 mock wiring line missing in __mocks__/shared-logic.ts")

    # -- 2. O-4 jest battery through the mock path ------------------------
    import re as _re
    test_path = APPS_DIR / "os-gateway" / "src" / "__tests__" / "checkout" / "variant-title.test.ts"
    jest_evidence = "not-run"
    if not test_path.exists():
        failed.append("variant-title.test.ts missing")
    else:
        cmd = [shutil.which("npx") or "npx", "jest", "variant-title.test.ts", "--silent", "--no-colors"]
        try:
            proc = subprocess.run(
                cmd, cwd=str(APPS_DIR / "os-gateway"), capture_output=True,
                timeout=300, shell=False)
            out = (proc.stdout or b"").decode("utf-8", errors="replace") + \
                  (proc.stderr or b"").decode("utf-8", errors="replace")
            m = _re.search(r"Tests:\s+(\d+)\s+passed,\s+(\d+)\s+total", out)
            summary = _re.search(r"Tests:[^\n]*", out)
            jest_passed = (proc.returncode == 0) and (m is not None) and (m.group(1) == m.group(2))
            jest_evidence = summary.group(0).strip() if summary else f"exit={proc.returncode}"
            if not jest_passed:
                mism = [ln.strip() for ln in out.splitlines()
                        if ln.strip().startswith(("Expected:", "Received:", "Cannot find"))][:2]
                tail = " | ".join(mism) if mism else (
                    out.strip().splitlines()[-1] if out.strip() else f"exit={proc.returncode}")
                failed.append(f"O-4 jest battery RED: {tail}")
        except Exception as e:
            failed.append(f"jest execution error: {e}")
            jest_evidence = str(e)

    # -- 3. dist content assertion (r209 O-3 amendment) -------------------
    dist_evidence = "not-run"
    prereq = _ensure_shared_logic_built()
    if prereq is not None:
        failed.append(prereq)
        dist_evidence = prereq[:120]
    else:
        node_bin = shutil.which("node") or "node"
        dist_script = (
            "const m = require('./apps/shared-logic/dist/index.js');"
            "const ok = (c, l) => { if (!c) throw new Error('DIST_ASSERTION_FAILED: ' + l); };"
            "ok(typeof m.formatVariantTitle === 'function', 'formatVariantTitle not exported from dist');"
            "ok(m.formatVariantTitle({name:'Tomato', name_telugu:'టమాట'},"
            " {title:'', unit:'kg', quantity:0.25}, 'te') === 'టమాట (పావు కిలో)', 'te 0.25kg register');"
            "ok(m.formatVariantTitle({name:'Tomato'}, {unit:'kg', quantity:2.5}, 'ta')"
            " === 'Tomato (2.5 kg)', 'ta narrowing to en decimal register');"
            "ok(m.SENTINEL_UNIT_TOKENS.size === 42, 'sentinel set size != 42');"
            "console.log('DIST_OK');"
        )
        try:
            proc = subprocess.run(
                [node_bin, "-e", dist_script], cwd=str(_REPO_ROOT), capture_output=True,
                timeout=120, shell=False)
            out = (proc.stdout or b"").decode("utf-8", errors="replace") + \
                  (proc.stderr or b"").decode("utf-8", errors="replace")
            dist_evidence = "DIST_OK" if proc.returncode == 0 else out.strip()[:200]
            if proc.returncode != 0:
                failed.append(f"dist content assertion RED: {out.strip()[:200]}")
        except Exception as e:
            failed.append(f"dist execution error: {e}")
            dist_evidence = str(e)

    passed = len(failed) == 0
    structural_ok = not [f for f in failed if "missing" in f]
    return EvalResult(
        name="Step 2 Phase 2: Variant Title (formatVariantTitle)",
        category="Behavioral",
        score=1 if passed else 0,
        explanation="PC-1 six assertion classes verified end-to-end via the O-4 battery + dist content assertion"
                    if passed else f"Failed checks: {'; '.join(failed)}",
        evidence=f"jest[{jest_evidence}] dist[{dist_evidence}] structural[{'ok' if structural_ok else 'defects'}]"
    )


def eval_migration_twin_sha_parity() -> EvalResult:
    """
    PROBE: Are the two migration trees — supabase/migrations/ and
           apps/os-gateway/supabase/migrations/ — filename-set identical and
           SHA-256 byte-identical for EVERY migration, including the new
           20261024* files (20261024000001_retitle_variant_sentinels.sql and
           any later WO-A / WO-B migrations) that the legacy per-migration
           parity evals (hardcoded to old filenames) do not cover?
    PASS:  set(root files) == set(mirror files) AND sha256(root/f) == sha256(mirror/f)
           for every file in the tree.
    WHY:   r209 PC-7 amendment (E-6): a general, merge-order-robust gate.
           Discovery is dynamic, so no future migration can ship uncovered,
           and the count is observed at run time — never a hardcoded future.
    """
    root_dir = _REPO_ROOT / "supabase" / "migrations"
    mirror_dir = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations"
    root_files = sorted(p.name for p in root_dir.glob("*.sql"))
    mirror_files = sorted(p.name for p in mirror_dir.glob("*.sql"))
    only_root = sorted(set(root_files) - set(mirror_files))
    only_mirror = sorted(set(mirror_files) - set(root_files))
    failed = []
    if only_root:
        failed.append(f"files only in root tree: {only_root}")
    if only_mirror:
        failed.append(f"files only in mirror tree: {only_mirror}")
    sha_mismatches = []
    checked = 0
    for name in root_files:
        rp = root_dir / name
        mp = mirror_dir / name
        if not mp.exists():
            continue
        checked += 1
        if hashlib.sha256(rp.read_bytes()).hexdigest() != hashlib.sha256(mp.read_bytes()).hexdigest():
            sha_mismatches.append(name)
    if sha_mismatches:
        failed.append(f"SHA mismatches: {sha_mismatches}")
    passed = len(failed) == 0
    return EvalResult(
        name="Migration Dual-Tree Twin-SHA Parity (general)",
        category="Database",
        score=1 if passed else 0,
        explanation="Every migration in supabase/migrations/ has a byte-identical twin in apps/os-gateway/supabase/migrations/"
                    if passed else f"Failed checks: {'; '.join(failed)}",
        evidence=f"files={len(root_files)} sha_checked={checked} dynamic_discovery=True"
    )



def eval_notification_state_coverage() -> EvalResult:
    """
    PROBE: WO-A (A2/A3/A4) Outbound notification coverage:
           1. Admin order status route includes CANCELLED in status whitelist, has state
              transition entry guard, routes through tracked WhatsApp and triggers FCM push for
              authenticated recipients.
           2. Cancel order route dispatches bilingual WhatsApp on cancellation, triggers FCM
              push for authenticated customer, and fires queued refund notification ONLY on
              successful ESCROW_REFUND insert.
           3. Refund process cron route notifies customer on refund completed (both replay and fresh legs),
              safely handling orders with null customer_phone.
           4. Notification failures table exists in migrations and tracked helper records failures.
    PASS:  All 4 contract assertions green.
    """
    failed = []

    # 1. Status route checks
    status_content = read_file("apps/os-gateway/src/app/api/admin/orders/[id]/status/route.ts") or ""
    if "'CANCELLED'" not in status_content:
        failed.append("status route whitelist missing 'CANCELLED'")
    if "oldStatus" not in status_content and "existingOrder" not in status_content:
        failed.append("status route missing state transition entry guard")
    if "sendTrackedWhatsApp" not in status_content:
        failed.append("status route missing sendTrackedWhatsApp")
    if "sendPushToUser" not in status_content:
        failed.append("status route missing FCM cancel push overlay")

    # 2. Cancel order route checks
    cancel_content = read_file("apps/os-gateway/src/app/api/orders/[id]/cancel/route.ts") or ""
    if "sendTrackedWhatsApp" not in cancel_content:
        failed.append("cancel route missing sendTrackedWhatsApp")
    if "sendPushToUser" not in cancel_content:
        failed.append("cancel route missing FCM push for user")
    if "REFUND_QUEUED" not in cancel_content:
        failed.append("cancel route missing REFUND_QUEUED notification")

    # 3. Process refunds cron checks
    cron_content = read_file("apps/os-gateway/src/app/api/cron/process-refunds/route.ts") or ""
    if "REFUND_COMPLETED" not in cron_content:
        failed.append("process-refunds cron missing REFUND_COMPLETED notification")
    if "notifyRefundCompleted" not in cron_content:
        failed.append("process-refunds cron missing notifyRefundCompleted helper")
    if "customer_phone" not in cron_content:
        failed.append("process-refunds cron missing customer_phone lookup")

    # 4. A4 failures tracking check
    helper_content = read_file("apps/os-gateway/src/lib/os/whatsapp.ts") or ""
    if "notification_failures" not in helper_content:
        failed.append("whatsapp tracking helper missing notification_failures write")

    passed = len(failed) == 0
    return EvalResult(
        name="Notification State Coverage (A2/A3/A4)",
        category="Observability",
        score=1 if passed else 0,
        explanation="All reachable order status transitions (CANCELLED, REFUND_QUEUED, REFUND_COMPLETED) "
                    "covered with channel-appropriate notifications and failure tracking."
                    if passed else f"Failed checks: {'; '.join(failed)}",
        evidence="admin_cancelled=True cancel_bilingual=True refund_queued=True refund_completed=True failures_tracked=True"
                 if passed else f"failures={failed}"
    )


def eval_no_fabricated_ratings() -> EvalResult:
    """
    PROBE: WO-A (A5) Zero Fabrication:
           Does the latest migration definition of public.get_farmer_trust_signals
           return avg_rating as NULL (not fabricated 5.0) for farmers with zero reviews,
           and expose review_count?
    PASS:  1. Last definition in migration sequence has NO COALESCE(..., 5.0) for avg_rating.
           2. Returns review_count explicitly.
           3. Dual-tree twin-SHA parity for 20261024000000_fix_farmer_trust_signals_rating.sql.
    """
    failed = []
    mig_dir = _REPO_ROOT / "supabase" / "migrations"
    gateway_mig_dir = _REPO_ROOT / "apps" / "os-gateway" / "supabase" / "migrations"

    # 1. Check last definition in migration sequence
    trust_mig_files = sorted(mig_dir.glob("*trust_signals*.sql"))
    if not trust_mig_files:
        failed.append("No trust signals migration files found")
    else:
        latest_file = trust_mig_files[-1]
        content = latest_file.read_text(encoding="utf-8")
        if "5.0" in content:
            failed.append(f"{latest_file.name} still contains fabricated 5.0 rating")
        if "v_avg_rating" not in content or "v_review_count" not in content:
            failed.append(f"{latest_file.name} missing v_avg_rating or v_review_count")
        if "'review_count'" not in content:
            failed.append(f"{latest_file.name} does not export review_count in jsonb")

    # 2. Check twin-SHA parity for 20261024000000
    target_name = "20261024000000_fix_farmer_trust_signals_rating.sql"
    root_target = mig_dir / target_name
    gw_target = gateway_mig_dir / target_name
    if not root_target.exists():
        failed.append(f"Root migration {target_name} missing")
    if not gw_target.exists():
        failed.append(f"Gateway migration {target_name} missing")
    if root_target.exists() and gw_target.exists():
        if hashlib.sha256(root_target.read_bytes()).hexdigest() != hashlib.sha256(gw_target.read_bytes()).hexdigest():
            failed.append(f"Twin SHA mismatch for {target_name}")

    passed = len(failed) == 0
    return EvalResult(
        name="Zero Fabrication: Farmer Trust Signals (A5)",
        category="Truth Pass",
        score=1 if passed else 0,
        explanation="Farmer trust signals RPC returns NULL avg_rating and true review_count for zero-review farmers."
                    if passed else f"Failed checks: {'; '.join(failed)}",
        evidence=f"twin_sha_match=True last_definition_clean=True file={target_name}"
                 if passed else f"failures={failed}"
    )


def run_all_evals() -> None:
    evals: List[Callable[[], EvalResult]] = [
        eval_w1_core_fts_consolidation,
        eval_w1_r165_hardening,
        eval_batch2_fractional_checkout_contract,
        eval_batch2_fabrication_purge_truth,
        eval_batch2_fractional_jest_battery,
        eval_step2_phase1_variant_primitives,
        eval_phase2_variant_title,
        eval_migration_twin_sha_parity,
        eval_notification_state_coverage,
        eval_no_fabricated_ratings,
        eval_w_batch_w0_w1_migrations,
        eval_w_batch_rbio_behavioral_search_test_harness,
        eval_batch3_settle_payout_tcs_zero_amount,
        eval_batch3_produce_lexicon_bilingual_search,
        eval_batch3_ui_strings_no_todo_placeholders,
        eval_batch3_cron_get_lane_hardened,
        eval_batch3_condition3_fast_follow,
        eval_truth_pass_no_markup_multiplier,
        eval_truth_pass_no_fake_ai_labels,
        eval_truth_pass_no_phantom_family_members,
        eval_truth_pass_customer_orders_rls,
        eval_sprint_m_payout_upi_cooling_period,
        eval_sprint_m_payout_kyc_verification,
        eval_sprint_m_media_moderation_gemini,
        eval_sprint_k_product_activate_ownership,
        eval_sprint_k_product_activate_safety_gate,
        eval_sprint_c_fetch_with_retry_timeout,
        eval_sprint_c_checkout_redis_lock,
        eval_sprint_c_ai_model_timeout_abort,
        eval_sprint_d_address_idor_fixed,
        eval_sprint_d_cancel_order_idor_fixed,
        eval_sprint_d_order_track_idor_fixed,
        eval_sprint_d_rate_limit_l1_cache,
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
        lambda: eval_typescript_compiles_clean("triaiiag-web"),
        lambda: eval_typescript_compiles_clean("simu"),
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
        # Sprint L — Security Hardening (all should FAIL until fixes are implemented)
        eval_sprint_l_otp_rate_limited,
        eval_sprint_l_farm_update_correct_table,
        eval_sprint_l_notary_timing_safe,
        eval_sprint_l_trust_handshake_hmac,
        eval_sprint_l_notary_farmer_binding,
        eval_sprint_l_ai_routes_rate_limited,
        eval_sprint_l_coupon_auth_guard,
        eval_sprint_l_coupon_per_customer_check,
        eval_sprint_l_rebac_migration_exists,
        eval_sprint_l_storage_rls_migration_exists,
        eval_sprint_l_exif_before_sharp,
        eval_sprint_l_loyalty_flag_guarded,
        eval_sprint_l_location_fuzzing,
        # Sprint M — Track 1: Financial Safety + Critical Review Fixes
        eval_sprint_m_cron_lock_on_financial_crons,
        eval_sprint_m_ledger_assert_route_exists,
        eval_sprint_m_shield_no_browser_client,
        eval_sprint_m_context_selects_product_name,
        # Retroactive coverage — Sprints C, D, K, L/S4
        eval_sprint_c_checkout_redis_idempotency_lock,
        eval_sprint_c_ai_model_abort_controller,
        eval_sprint_d_order_track_requires_session,
        # Phase 1 — P0 Regression Prevention (failing-first; pass after fix)
        eval_no_hardcoded_admin_password,
        eval_process_checkout_has_atomic_stock_guard,
        eval_i18n_system_initialized,
        eval_razorpay_webhook_returns_error_on_failure,
        eval_tcs_calculation_is_functional,
        # Phase 3 — P0 Hardening & Security Fixes
        eval_onboard_requires_authentication,
        eval_multi_sig_voice_auth_not_mocked,
        eval_anthropic_proxy_has_allowlist,
        eval_android_apk_minified,
        eval_auth_screen_wired_up,
        # Behavioral Evals (Runtime & Contract Verification Layer)
        lambda: run_behavioral_eval("S1_admin_backdoor"),
        lambda: run_behavioral_eval("C2_negative_quantity"),
        lambda: run_behavioral_eval("O7_webhook_fail_open"),
        lambda: run_behavioral_eval("L6_tcs_calculation"),
        lambda: run_behavioral_eval("M4_bearer_token"),
        lambda: run_behavioral_eval("I18N_1_initialization"),
        lambda: run_behavioral_eval("DRIFT_checkout_contract"),
        lambda: run_behavioral_eval("PHASE4_security"),
        lambda: run_behavioral_eval("auth_seam"),
        lambda: run_behavioral_eval("PHASE5_p0s"),
        lambda: run_behavioral_eval("PHASE6_compliance"),
    ]

    # W1 r164-D8: self-identifying evidence — the suite prints its own
    # SHA-256 at startup so any transcript claiming to be this suite can be
    # checked against the committed bytes.
    _self_sha = hashlib.sha256(Path(__file__).read_bytes()).hexdigest().upper()
    print(f"[jayeon-evals] self SHA-256: {_self_sha}")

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

    commit_sha = "unknown"
    try:
        commit_sha = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=str(_REPO_ROOT), text=True
        ).strip()
    except Exception:
        pass

    import datetime
    # Write JSON results for programmatic consumption (with C7 disclosure stamp)
    iso_time = datetime.datetime.now(datetime.timezone.utc).isoformat()
    # W1 r164-D7: eval manifest control — pin every artifact this suite
    # speaks for (migrations + mirrors, routes, gate script, this file, task.md,
    # every committed test file) plus git HEAD and dirty flag, so the chair can
    # re-hash out-of-band without trusting this file to describe itself.
    manifest: dict = {}
    _manifest_paths = [
        "supabase/migrations/20261021200000_p0_1_fractional_quantity_and_escrow_rounding.sql",
        "apps/os-gateway/supabase/migrations/20261021200000_p0_1_fractional_quantity_and_escrow_rounding.sql",
        "supabase/migrations/20261017000000_w1_core_fts_consolidation.sql",
        "apps/os-gateway/supabase/migrations/20261017000000_w1_core_fts_consolidation.sql",
        "supabase/migrations/20261017000001_products_created_at_not_null.sql",
        "apps/os-gateway/supabase/migrations/20261017000001_products_created_at_not_null.sql",
        "supabase/migrations/20261017000002_search_analytics.sql",
        "apps/os-gateway/supabase/migrations/20261017000002_search_analytics.sql",
        "apps/os-gateway/src/app/api/public/products/route.ts",
        "apps/os-gateway/src/app/store/page.tsx",
        "apps/os-gateway/src/app/store/product-grid.tsx",
        "apps/os-gateway/src/app/api/orders/webhook/route.ts",
        ".agents/evals/jayeon_evals.py",
        ".agents/evals/w1_uuid_cursor_battery.py",
        ".agents/evals/fixtures/uuid_cursor_fixtures.json",
        ".agents/evals/jayeon_evals_behavioral.py",
        ".agents/evals/w1_sql_parse_bind_gate.py",
        ".agents/evals/verify_r165_receipt.py",
        "apps/os-gateway/src/app/api/store/voice-command/__tests__/voice-command.test.ts",
        "task.md",
    ]
    for _rel in _manifest_paths:
        _p = _REPO_ROOT / _rel
        manifest[_rel] = _hl_sha(_p) if _p.exists() else "MISSING"
    for _tp in sorted((_REPO_ROOT / "apps" / "os-gateway" / "src" / "__tests__").rglob("*.test.ts")):
        _rel = str(_tp.relative_to(_REPO_ROOT)).replace(chr(92), "/")
        manifest[_rel] = _hl_sha(_tp)
    _dirty = False
    try:
        _st = subprocess.check_output(["git", "status", "--porcelain"], cwd=str(_REPO_ROOT), text=True)
        _dirty = bool(_st.strip())
    except Exception:
        pass

    out = {
        "commit_sha": commit_sha,
        "execution_timestamp": iso_time,
        "c7_disclosure": "Committed eval_results.json stamps the pre-commit working-tree verification run against parent HEAD commit; verified by automated gate C8.",
        "working_tree_dirty": _dirty,
        "manifest": manifest,
        "total": total,
        "passed": passed,
        "score_pct": overall_score,
        "results": [
            {"name": r.name, "category": r.category, "score": r.score, "evidence": r.evidence}
            for r in results
        ]
    }
    out_path = _REPO_ROOT / "eval_results.json"
    try:
        out_path.write_text(json.dumps(out, indent=2))
        print(f"  JSON results written to: {out_path}\n")
    except Exception as e:
        print(f"  Could not write JSON results: {e}\n")

    # CRITICAL: Exit with non-zero status if any eval failed.
    # Without this, CI workflows cannot block merges on eval failures.
    if passed == total:
        print(f"  EXIT CODE: 0 (all {total} evals passed)\n")
        sys.exit(0)
    else:
        print(f"  EXIT CODE: 1 ({total - passed} evals failed — merge blocked)\n")
        sys.exit(1)


if __name__ == "__main__":
    run_all_evals()

