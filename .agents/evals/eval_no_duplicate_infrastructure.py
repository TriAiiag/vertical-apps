"""
Anti-Duplication Eval — prevents AI from re-inventing existing infrastructure.

PROBE: Before creating a new table, route, or bucket — does one already exist?
PASS: The CODEBASE_INVENTORY.md exists and is recent (< 7 days old).
FAIL: Inventory missing or stale (AI might build duplicates without knowing what exists).

This eval enforces the "Move 0" rule: "Does this already exist?" must be checked
BEFORE writing any code.
"""

import os
from pathlib import Path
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
            evidence="Run the Codebase Cartographer agent to generate it."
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

    # Check freshness (within 7 days)
    mtime = datetime.fromtimestamp(inventory_file.stat().st_mtime)
    age = datetime.now() - mtime
    if age > timedelta(days=7):
        return EvalResult(
            name="Codebase Inventory Exists",
            category="Protocol",
            score=0,
            explanation=f"CODEBASE_INVENTORY.md is stale ({age.days} days old). Re-run Cartographer.",
            evidence=f"Last updated: {mtime.strftime('%Y-%m-%d %H:%M')}"
        )

    return EvalResult(
        name="Codebase Inventory Exists",
        category="Protocol",
        score=1,
        explanation="Codebase inventory exists and is current.",
        evidence=f"Size: {size} bytes, updated: {mtime.strftime('%Y-%m-%d %H:%M')} ({age.days}d ago)"
    )


def eval_no_duplicate_table_names() -> EvalResult:
    """
    PROBE: Are there SQL migration files that create tables with the same purpose?
    PASS: No two migrations create tables with overlapping purposes.
    WHY: AI agents may create a new table that duplicates an existing one
         (e.g., creating 'farm_clips' when 'harvest_logs' already exists).
    NOTE: This is a heuristic — checks for known duplicate patterns.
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

    # Read all migration files and extract CREATE TABLE names
    table_names = set()
    duplicates = []

    for sql_file in migrations_dir.glob("*.sql"):
        content = sql_file.read_text(encoding="utf-8", errors="ignore")
        # Find all CREATE TABLE statements
        import re
        matches = re.findall(r'CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)', content, re.IGNORECASE)
        for match in matches:
            table_name = match.lower()
            if table_name in table_names:
                duplicates.append(f"{table_name} (in {sql_file.name})")
            table_names.add(table_name)

    # Also check: are there tables in code that aren't in migrations?
    # (created manually in Supabase Dashboard)
    # This is informational, not a failure

    passed = len(duplicates) == 0
    return EvalResult(
        name="No Duplicate Table Names",
        category="Protocol",
        score=1 if passed else 0,
        explanation="No two migrations create the same table.",
        evidence=f"Tables in migrations: {len(table_names)}. Duplicates: {duplicates}" if duplicates
                 else f"{len(table_names)} unique tables across {len(list(migrations_dir.glob('*.sql')))} migration files."
    )
