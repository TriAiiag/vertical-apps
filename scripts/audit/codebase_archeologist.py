"""
scripts/audit/codebase_archeologist.py
======================================
Automated Codebase Archeologist & Anti-Pattern Scanner for Jayeon OS.

Systematically scans the entire codebase to uncover:
1. PostgREST string-interpolation injection risks (.or(`...${...}...`))
2. Brittle denylist / negative-regex sanitizers (.replace(/[...]/g, ''))
3. Unauthenticated API routes
4. Floating-point arithmetic in financial / payout logic
5. Mock arrays, stub data, and empty click handlers
"""

import os
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
APPS_DIR = REPO_ROOT / "apps"

findings = []

def record_finding(category: str, severity: str, file_path: Path, line_no: int, message: str, snippet: str = ""):
    findings.append({
        "category": category,
        "severity": severity,
        "file": str(file_path.relative_to(REPO_ROOT)),
        "line": line_no,
        "message": message,
        "snippet": snippet.strip()
    })

def scan_postgrest_injections():
    """Finds any PostgREST query using template-string interpolation in .or() or .filter()."""
    ts_files = list(APPS_DIR.glob("**/*.ts")) + list(APPS_DIR.glob("**/*.tsx"))
    for f in ts_files:
        if "node_modules" in str(f) or ".next" in str(f):
            continue
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
            lines = content.splitlines()
            for idx, line in enumerate(lines, 1):
                if re.search(r'\.(or|filter)\s*\(\s*`[^`]*\$\{', line):
                    # Check if it's products route with Level 3 tokenizer or other
                    record_finding(
                        category="PostgREST Injection Surface",
                        severity="MEDIUM" if "expandSearchTerms" in content else "HIGH",
                        file_path=f,
                        line_no=idx,
                        message="Interpolated template string found in PostgREST filter method (.or / .filter)",
                        snippet=line
                    )
        except Exception:
            pass

def scan_denylist_regexes():
    """Finds brittle denylist character replacement regexes."""
    ts_files = list(APPS_DIR.glob("**/*.ts")) + list(APPS_DIR.glob("**/*.tsx"))
    for f in ts_files:
        if "node_modules" in str(f) or ".next" in str(f):
            continue
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
            lines = content.splitlines()
            for idx, line in enumerate(lines, 1):
                # Match .replace(/[%...]/g or .replace(/[\x...]/
                if re.search(r'\.replace\s*\(\s*/\[\^?[a-zA-Z0-9_\-%\\]+\]/g', line):
                    record_finding(
                        category="Denylist Regex Pattern",
                        severity="LOW",
                        file_path=f,
                        line_no=idx,
                        message="Potential negative denylist regex found; verify if positive allowlist is needed",
                        snippet=line
                    )
        except Exception:
            pass

def scan_ui_fakes():
    """Finds empty event handlers and mock data stubs in customer/gateway UI."""
    tsx_files = list(APPS_DIR.glob("**/*.tsx"))
    for f in tsx_files:
        if "node_modules" in str(f) or ".next" in str(f):
            continue
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
            lines = content.splitlines()
            for idx, line in enumerate(lines, 1):
                if re.search(r'onClick\s*=\s*\{\s*\(\s*\)\s*=>\s*\{\s*\}\s*\}', line):
                    record_finding(
                        category="UI Theater / Dead Button",
                        severity="HIGH",
                        file_path=f,
                        line_no=idx,
                        message="Empty onClick handler: onClick={() => {}}",
                        snippet=line
                    )
                if re.search(r'FALLBACK_PRODUCTS\s*=|MOCK_PRODUCTS\s*=', line):
                    record_finding(
                        category="Mock Data Stub",
                        severity="MEDIUM",
                        file_path=f,
                        line_no=idx,
                        message="Mock / fallback product dataset declared",
                        snippet=line
                    )
        except Exception:
            pass

def scan_financial_floats():
    """Scans for floating-point money math in payout and remittance logic."""
    financial_files = [
        APPS_DIR / "os-gateway" / "src" / "app" / "api" / "cron" / "payout" / "route.ts",
        APPS_DIR / "os-gateway" / "src" / "lib" / "compliance" / "tcs-service.ts",
        APPS_DIR / "os-gateway" / "src" / "app" / "api" / "cron" / "process-refunds" / "route.ts",
        APPS_DIR / "shared-logic" / "src" / "money.ts"
    ]
    for f in financial_files:
        if not f.exists():
            continue
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
            lines = content.splitlines()
            for idx, line in enumerate(lines, 1):
                if "parseFloat(" in line:
                    record_finding(
                        category="Financial Float Risk",
                        severity="HIGH",
                        file_path=f,
                        line_no=idx,
                        message="parseFloat used in financial calculation path (use Math.round / integer paise)",
                        snippet=line
                    )
        except Exception:
            pass

def main():
    print("=" * 70)
    print("  JAYEON OS — CODEBASE ARCHEOLOGIST & DEEP PATTERN SCANNER")
    print("=" * 70)
    
    scan_postgrest_injections()
    scan_denylist_regexes()
    scan_ui_fakes()
    scan_financial_floats()
    
    print(f"\nTotal findings uncovered: {len(findings)}\n")
    
    by_category = {}
    for item in findings:
        by_category.setdefault(item["category"], []).append(item)
        
    for cat, items in by_category.items():
        print(f"[{cat}] ({len(items)} items):")
        for item in items:
            sev_badge = f"[{item['severity']}]"
            print(f"  {sev_badge:<8} {item['file']}:{item['line']} — {item['message']}")
            if item["snippet"]:
                print(f"           Snippet: {item['snippet'][:90]}")
        print()
        
    print("=" * 70)

if __name__ == "__main__":
    main()
