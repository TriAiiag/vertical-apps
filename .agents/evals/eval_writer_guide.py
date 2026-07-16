"""
eval_writer_guide.md — How to Add a New Eval in 5 Minutes
===========================================================

When you find a new issue (or a new eval is logged in NEW_FINDINGS.md),
follow this guide to convert it into a machine-verifiable probe.

You do NOT need to be a Python expert. Every eval is the same 4-part structure.
"""

# ===========================================================
# THE 4-PART EVAL TEMPLATE (Copy-paste this, fill in the blanks)
# ===========================================================

EVAL_TEMPLATE = '''
def eval_YOUR_EVAL_NAME_HERE() -> EvalResult:
    """
    PROBE:  [What are you checking for? One sentence.]
    PASS:   [What is the passing condition? Be precise — a number, a count, an exit code.]
    WHY:    [Why does this matter? What goes wrong if it fails?]
    """
    # ── STEP 1: Find the files you want to check ──────────────────────────
    # Option A: All files of a type in the apps directory
    files = list(APPS_DIR.rglob("hooks/*.ts"))

    # Option B: One specific file
    # target = APPS_DIR / "os-gateway" / "src" / "lib" / "security" / "route-guards.ts"
    # files = [target]

    # Option C: Run a shell command (tsc, grep, etc.)
    # result = subprocess.run(["npx", "tsc", "--noEmit"], cwd=str(APPS_DIR / "os-gateway"), ...)

    # ── STEP 2: Check the condition ───────────────────────────────────────
    violations = []
    for f in files:
        content = f.read_text(encoding="utf-8", errors="ignore")
        if "BAD_PATTERN_HERE" in content:          # <-- replace with what you're looking for
            violations.append(str(f.name))

    # ── STEP 3: Return pass/fail with evidence ────────────────────────────
    passed = len(violations) == 0
    return EvalResult(
        name="YOUR EVAL NAME HERE",
        category="Security",  # Security | Resilience | Compilation | Protocol | UX
        score=1 if passed else 0,
        explanation="[One sentence: what this eval enforces]",
        evidence=f"Violations: {violations}" if violations else "[Zero violations message]"
    )
'''

# ===========================================================
# REAL EXAMPLES — Use these as references
# ===========================================================

EXAMPLES = {

    "EXAMPLE 1 — Pattern grep (simplest)": '''
def eval_no_hardcoded_rupee_symbol() -> EvalResult:
    """
    PROBE:  Are there hardcoded rupee symbols in generic components?
    PASS:   Zero hardcoded "₹" in non-India-specific components.
    WHY:    Violates i18n catch-pattern domain 6. Breaks if app goes global.
    """
    files = list(APPS_DIR.rglob("*.tsx"))
    violations = []
    for f in files:
        if "india" in str(f).lower() or "payment" in str(f).lower():
            continue  # These are intentionally India-specific
        content = f.read_text(encoding="utf-8", errors="ignore")
        if '"₹"' in content or "'₹'" in content:
            violations.append(f.name)

    passed = len(violations) == 0
    return EvalResult(
        name="No Hardcoded Rupee Symbol in Generic Components",
        category="Protocol",
        score=1 if passed else 0,
        explanation="Generic components must use Intl.NumberFormat, not hardcoded ₹.",
        evidence=f"Violations: {violations}" if violations else "Clean — no hardcoded ₹ found."
    )
''',

    "EXAMPLE 2 — File must contain X (existence check)": '''
def eval_all_forms_have_error_state() -> EvalResult:
    """
    PROBE:  Do all form components have an explicit error state variable?
    PASS:   Every component with setLoading also has setError.
    WHY:    UX domain 10 — async operations must have loading/error/success states.
    """
    form_components = list(APPS_DIR.rglob("*.tsx"))
    violations = []
    for f in form_components:
        content = f.read_text(encoding="utf-8", errors="ignore")
        has_loading = "setLoading" in content
        has_error = "setError" in content
        if has_loading and not has_error:
            violations.append(f.name)

    passed = len(violations) == 0
    return EvalResult(
        name="All Forms Have Explicit Error State",
        category="UX",
        score=1 if passed else 0,
        explanation="Components with loading state must also have error state.",
        evidence=f"Missing error state: {violations}" if violations else "All forms handle errors."
    )
''',

    "EXAMPLE 3 — Shell command (compilation, tsc, etc.)": '''
def eval_no_console_log_in_production_hooks() -> EvalResult:
    """
    PROBE:  Are there console.log statements in production hooks?
    PASS:   Zero console.log calls in any hooks/*.ts file.
    WHY:    Observability domain 3 — console.log leaks internals to browser dev tools.
    """
    hook_files = list(APPS_DIR.rglob("hooks/*.ts"))
    violations = []
    for f in hook_files:
        content = f.read_text(encoding="utf-8", errors="ignore")
        lines = [l.strip() for l in content.splitlines() if "console.log(" in l
                 and not l.strip().startswith("//")]  # Ignore commented-out logs
        if lines:
            violations.append(f"{f.name}: {len(lines)} console.log(s)")

    passed = len(violations) == 0
    return EvalResult(
        name="No console.log in Production Hooks",
        category="Resilience",
        score=1 if passed else 0,
        explanation="Production hooks must not leak internals via console.log.",
        evidence=f"Violations: {violations}" if violations else "Clean — no console.log in hooks."
    )
''',

}

# ===========================================================
# HOW TO ADD YOUR NEW EVAL TO THE SUITE (3 steps)
# ===========================================================

STEPS = """
STEP 1: Write the function using the template above.
        Add it to: .agents/evals/jayeon_evals.py

STEP 2: Add it to the `evals` list in `run_all_evals()`:
        evals: List[Callable[[], EvalResult]] = [
            ...existing evals...
            eval_YOUR_EVAL_NAME_HERE,    # <-- add here
        ]

STEP 3: Update NEW_FINDINGS.md — change [PENDING] to [EVAL-ADDED].
        Run the eval suite to confirm it works:
          python .agents\\evals\\jayeon_evals.py

That's it. The new eval will run automatically in every future session.
"""

# ===========================================================
# DECISION GUIDE — Should This Be an Eval?
# ===========================================================

DECISION_GUIDE = """
ASK YOURSELF:

1. Can I write a grep/file-read/shell command that checks for this? 
   YES → Write an eval. NO → Write a catch-pattern rule instead (human guidance).

2. Is this a one-off bug in a specific file?
   YES → Fix the bug. Don't write an eval (too narrow).
   Is this a PATTERN that could happen in other files?
   YES → Write an eval.

3. Does this eval have a crisp pass/fail condition?
   YES → Write it.
   NO (e.g. "UX should feel good") → Can't be an eval. Write a catch-pattern.

RULE OF THUMB:
  If a junior dev could repeat this mistake in a new file → write an eval.
  If it's a one-time architecture decision → write it in .architecture-tenets.md.
  If it's a behavioral rule for AI → write it in catch-patterns.md.
"""

if __name__ == "__main__":
    print(EVAL_TEMPLATE)
    print("\n--- EXAMPLES ---")
    for name, code in EXAMPLES.items():
        print(f"\n{name}:\n{code}")
    print(STEPS)
    print(DECISION_GUIDE)
