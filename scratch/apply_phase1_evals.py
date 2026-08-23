import os
import re
from pathlib import Path

evals_file = Path(".agents/evals/jayeon_evals.py")
new_evals_file = Path(r"R:\JAYEON-OS-BUNDLE-REVIEW\JAYEON-OS-COMPLETE-BUNDLE\1-phase-1-verified-bundle\new_evals.py")

content = evals_file.read_text(encoding="utf-8")
new_evals_content = new_evals_file.read_text(encoding="utf-8")

# 1. Add import sys if not present
if "import sys" not in content:
    content = content.replace("import subprocess\n", "import subprocess\nimport sys\n")

# 2. Extract the 5 functions from new_evals.py
funcs_match = re.search(r"(def eval_no_hardcoded_admin_password\(\) -> EvalResult:[\s\S]*?)(?=# ───+\s*# REGISTRATION)", new_evals_content)
if not funcs_match:
    raise ValueError("Could not extract functions from new_evals.py")
new_funcs = funcs_match.group(1).strip()

# Insert new functions right before `def run_all_evals() -> None:`
if "def eval_no_hardcoded_admin_password" not in content:
    content = content.replace(
        "def run_all_evals() -> None:",
        f"# ──────────────────────────────────────────────────\n# CATEGORY 5: P0 REGRESSION PREVENTION (Phase 1)\n# ──────────────────────────────────────────────────\n\n{new_funcs}\n\n\ndef run_all_evals() -> None:"
    )

# 3. Register in evals list
new_registration = """        # Phase 1 — P0 Regression Prevention (failing-first; pass after fix)
        eval_no_hardcoded_admin_password,
        eval_process_checkout_has_atomic_stock_guard,
        eval_i18n_system_initialized,
        eval_razorpay_webhook_returns_error_on_failure,
        eval_tcs_calculation_is_functional,"""

if "eval_no_hardcoded_admin_password," not in content:
    content = content.replace(
        "        eval_sprint_d_rate_limit_l1_cache,\n    ]",
        f"        eval_sprint_d_rate_limit_l1_cache,\n{new_registration}\n    ]"
    )

# 4. Add sys.exit() at the end of run_all_evals()
sys_exit_block = """    # CRITICAL: Exit with non-zero status if any eval failed.
    # Without this, CI workflows cannot block merges on eval failures.
    if passed == total:
        print(f"  EXIT CODE: 0 (all {total} evals passed)\\n")
        sys.exit(0)
    else:
        print(f"  EXIT CODE: 1 ({total - passed} evals failed — merge blocked)\\n")
        sys.exit(1)"""

target_end = """    try:
        out_path.write_text(json.dumps(out, indent=2))
        print(f"  JSON results written to: {out_path}\\n")
    except Exception as e:
        print(f"  Could not write JSON results: {e}\\n")


if __name__ == "__main__":"""

replacement_end = """    try:
        out_path.write_text(json.dumps(out, indent=2))
        print(f"  JSON results written to: {out_path}\\n")
    except Exception as e:
        print(f"  Could not write JSON results: {e}\\n")

    # CRITICAL: Exit with non-zero status if any eval failed.
    # Without this, CI workflows cannot block merges on eval failures.
    if passed == total:
        print(f"  EXIT CODE: 0 (all {total} evals passed)\\n")
        sys.exit(0)
    else:
        print(f"  EXIT CODE: 1 ({total - passed} evals failed — merge blocked)\\n")
        sys.exit(1)


if __name__ == "__main__":"""

if "sys.exit(" not in content:
    content = content.replace(target_end, replacement_end)

evals_file.write_text(content, encoding="utf-8")
print("Successfully applied Phase 1 evals and sys.exit() updates to jayeon_evals.py!")
