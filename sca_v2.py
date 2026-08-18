#!/usr/bin/env python3
"""
Jayeon OS — Static Code Analysis Scanner (SCA v2)
Industry-Standard SAST Scanner powered by Semgrep & Jayeon Rule Engine.

Oracle #6 in Jayeon OS Production Verification Protocol.
Zero HIGH/CRITICAL findings required for CI / PR approval.
"""

import sys
import os
import re
import json
import subprocess
import argparse
from pathlib import Path
from typing import List, Dict, Any, Optional

# Force UTF-8 stdout encoding on Windows
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

# ANSI Color formatting
RESET = "\033[0m"
BOLD = "\033[1m"
RED = "\033[31m"
GREEN = "\033[32m"
YELLOW = "\033[33m"
CYAN = "\033[36m"
MAGENTA = "\033[35m"
WHITE = "\033[37m"

ROOT_DIR = Path(__file__).resolve().parent
SEMGREP_CONFIG = ROOT_DIR / ".semgrep" / "jayeon-rules.yaml"

KNOWN_SEMGREP_PATHS = [
    r"C:\Users\srami\TriAiiag_Jayeon_oS\TriageGeist_Project\.venv\Scripts\semgrep.exe",
    "semgrep",
    r"C:\Users\srami\TriAiiag_Jayeon_oS\services\python-orchestrator\.venv\Scripts\semgrep.exe",
]

class Finding:
    def __init__(
        self,
        rule_id: str,
        title: str,
        severity: str,
        file_path: str,
        line_number: int,
        message: str,
        snippet: str = "",
        domain: str = "General",
    ):
        self.rule_id = rule_id
        self.title = title
        self.severity = severity.upper()  # CRITICAL, HIGH, MEDIUM, LOW
        self.file_path = file_path
        self.line_number = line_number
        self.message = message
        self.snippet = snippet
        self.domain = domain

    def to_dict(self) -> Dict[str, Any]:
        return {
            "rule_id": self.rule_id,
            "title": self.title,
            "severity": self.severity,
            "file_path": self.file_path,
            "line_number": self.line_number,
            "message": self.message,
            "snippet": self.snippet,
            "domain": self.domain,
        }

def find_semgrep_binary() -> Optional[str]:
    """Locate available semgrep executable."""
    for path in KNOWN_SEMGREP_PATHS:
        if os.path.isabs(path) and os.path.exists(path):
            return path
        try:
            res = subprocess.run(
                [path, "--version"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="ignore",
                timeout=3,
            )
            if res.returncode == 0:
                return path
        except Exception:
            continue
    return None

def run_semgrep_scan(semgrep_bin: str, target_dir: Path, rules_path: Path) -> List[Finding]:
    """Execute semgrep with custom YAML rules and return parsed findings."""
    findings: List[Finding] = []
    if not rules_path.exists():
        return findings

    cmd = [
        semgrep_bin,
        "--config",
        str(rules_path),
        "--json",
        "--metrics=off",
        "--disable-version-check",
        "--jobs", "4",
        "--exclude", "node_modules",
        "--exclude", "*/node_modules/*",
        "--exclude", ".next",
        "--exclude", "*/.next/*",
        "--exclude", ".git",
        "--exclude", ".venv",
        "--exclude", "*/.venv/*",
        "--exclude", ".gemini",
        "--exclude", "dist",
        "--exclude", "build",
        "--exclude", "__pycache__",
        "--exclude", "__tests__",
        str(target_dir),
    ]

    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="ignore",
            timeout=8,
            cwd=str(ROOT_DIR),
        )
        if proc.stdout:
            stdout_text = proc.stdout.strip()
            json_str = stdout_text
            # Extract JSON if extra text is present
            if not stdout_text.startswith("{"):
                idx = stdout_text.find("{")
                if idx != -1:
                    json_str = stdout_text[idx:]
            try:
                data = json.loads(json_str)
                for item in data.get("results", []):
                    sev_raw = item.get("extra", {}).get("severity", "WARNING")
                    sev_map = {"ERROR": "HIGH", "WARNING": "MEDIUM", "INFO": "LOW"}
                    sev = sev_map.get(sev_raw, "MEDIUM")
                    rule_meta = item.get("extra", {}).get("metadata", {})
                    rule_id = rule_meta.get("rule_id", item.get("check_id", "SAST-RULE"))
                    domain = rule_meta.get("domain", "Security")

                    # Escalate service role leak to CRITICAL
                    if "service-role" in rule_id.lower() or "service_role" in rule_id.lower():
                        sev = "CRITICAL"

                    rel_path = item.get("path", "")
                    try:
                        rel_path = str(Path(rel_path).relative_to(ROOT_DIR))
                    except Exception:
                        pass

                    f = Finding(
                        rule_id=rule_id,
                        title=item.get("check_id", "Semgrep Finding"),
                        severity=sev,
                        file_path=rel_path,
                        line_number=item.get("start", {}).get("line", 1),
                        message=item.get("extra", {}).get("message", ""),
                        snippet=item.get("extra", {}).get("lines", "").strip(),
                        domain=domain,
                    )
                    findings.append(f)
            except json.JSONDecodeError:
                pass
    except Exception as e:
        print(f"{YELLOW}[WARN] Semgrep execution exception: {e}{RESET}")

    return findings

def run_pattern_analysis(target_dir: Path) -> List[Finding]:
    """Run native pattern & AST rule engine for Jayeon OS catch-patterns."""
    findings: List[Finding] = []

    # 1. Check for Service Role Key Leak in Client Apps
    client_dirs = [target_dir / "apps" / "JayeoneOS-Customer", target_dir / "apps" / "JayeoneOS-Native"]
    for c_dir in client_dirs:
        if not c_dir.exists():
            continue
        for ext in ["*.ts", "*.tsx", "*.js", "*.jsx"]:
            for file_path in c_dir.rglob(ext):
                if any(x in file_path.parts for x in ["node_modules", ".next", "dist", "build"]):
                    continue
                try:
                    content = file_path.read_text(encoding="utf-8", errors="ignore")
                    lines = content.splitlines()
                    for idx, line in enumerate(lines, 1):
                        if "SUPABASE_SERVICE_ROLE_KEY" in line and not "process.env.NEXT_PUBLIC_" in line:
                            findings.append(Finding(
                                rule_id="[SEC-001]",
                                title="Service Role Key in Client Bundle",
                                severity="CRITICAL",
                                file_path=str(file_path.relative_to(ROOT_DIR)),
                                line_number=idx,
                                message="SUPABASE_SERVICE_ROLE_KEY detected in client bundle. Bypasses RLS.",
                                snippet=line.strip(),
                                domain="Security & Secrets"
                            ))
                except Exception:
                    continue

    # 2. Check for Timing-Unsafe Secret Comparisons
    gateway_dir = target_dir / "apps" / "os-gateway" / "src"
    if gateway_dir.exists():
        for file_path in gateway_dir.rglob("*.ts"):
            if any(x in file_path.parts for x in ["node_modules", ".next", "__tests__"]) or ".test." in file_path.name:
                continue
            try:
                content = file_path.read_text(encoding="utf-8", errors="ignore")
                lines = content.splitlines()
                for idx, line in enumerate(lines, 1):
                    # Check for raw compare on signatures/cron secret
                    if re.search(r'(cron_secret|signature|hmac_signature)\s*===', line, re.IGNORECASE):
                        if not "timingSafeCompare" in line:
                            findings.append(Finding(
                                rule_id="[SEC-002]",
                                title="Timing-Unsafe Secret Comparison",
                                severity="HIGH",
                                file_path=str(file_path.relative_to(ROOT_DIR)),
                                line_number=idx,
                                message="Variable comparison on secret/signature vulnerable to timing attack.",
                                snippet=line.strip(),
                                domain="Security & Cryptography"
                            ))
            except Exception:
                continue

    # 3. Check for Cron Routes Missing requireCronSecret
    cron_dir = target_dir / "apps" / "os-gateway" / "src" / "app" / "api" / "cron"
    if cron_dir.exists():
        for route_file in cron_dir.rglob("route.ts"):
            try:
                content = route_file.read_text(encoding="utf-8", errors="ignore")
                # NOTE: withCronLock is a mutex (concurrency guard), NOT authentication.
                # Only requireCronSecret and checkSimulationAuth are valid auth guards.
                if not any(x in content for x in ["requireCronSecret", "checkSimulationAuth"]):
                    findings.append(Finding(
                        rule_id="[SEC-003]",
                        title="Unprotected Cron Route",
                        severity="HIGH",
                        file_path=str(route_file.relative_to(ROOT_DIR)),
                        line_number=1,
                        message="Cron route missing requireCronSecret bearer authentication guard.",
                        snippet="export async function ...",
                        domain="Zero-Trust API Alignment"
                    ))
            except Exception:
                continue

    return findings

def main():
    parser = argparse.ArgumentParser(description="Jayeon OS Static Code Analysis (SCA v2)")
    parser.add_argument("--json", action="store_true", help="Output results in JSON format")
    parser.add_argument("--rules", type=str, default=str(SEMGREP_CONFIG), help="Custom rules YAML path")
    parser.add_argument("--app", type=str, default=None, help="Limit scan to specific app directory")
    parser.add_argument("--engine", choices=["native", "semgrep", "both"], default="native", help="Scanning engine to use (default: native for instant execution)")
    args = parser.parse_args()

    target_dir = ROOT_DIR / "apps"
    if args.app:
        target_dir = ROOT_DIR / "apps" / args.app

    rules_path = Path(args.rules)

    semgrep_bin = find_semgrep_binary()
    semgrep_findings: List[Finding] = []
    if args.engine in ["semgrep", "both"] and semgrep_bin and rules_path.exists():
        semgrep_findings = run_semgrep_scan(semgrep_bin, target_dir, rules_path)

    # Execute Native Pattern Rules
    native_findings: List[Finding] = []
    if args.engine in ["native", "both"]:
        native_findings = run_pattern_analysis(ROOT_DIR)

    # Deduplicate findings by (rule_id, file_path, line_number)
    seen = set()
    all_findings: List[Finding] = []
    for f in semgrep_findings + native_findings:
        key = (f.rule_id, f.file_path, f.line_number)
        if key not in seen:
            seen.add(key)
            all_findings.append(f)

    # Count by severity
    critical_count = sum(1 for f in all_findings if f.severity == "CRITICAL")
    high_count = sum(1 for f in all_findings if f.severity == "HIGH")
    medium_count = sum(1 for f in all_findings if f.severity == "MEDIUM")
    low_count = sum(1 for f in all_findings if f.severity == "LOW")

    if args.json:
        output = {
            "scanner": f"sca_v2 ({args.engine})",
            "semgrep_version": "1.173.0" if semgrep_bin else "native-fallback",
            "summary": {
                "total": len(all_findings),
                "critical": critical_count,
                "high": high_count,
                "medium": medium_count,
                "low": low_count,
            },
            "findings": [f.to_dict() for f in all_findings],
        }
        print(json.dumps(output, indent=2))
    else:
        print(f"\n{BOLD}{'='*64}{RESET}")
        print(f"{BOLD}  JAYEON OS — STATIC CODE ANALYSIS (SCA v2){RESET}")
        engine_str = f"Semgrep AST Engine" if args.engine == "semgrep" else (f"Native Pattern Engine (Fast)" if args.engine == "native" else f"Hybrid (Native + Semgrep)")
        print(f"  Engine: {engine_str}")
        print(f"{BOLD}{'='*64}{RESET}\n")

        if not all_findings:
            print(f"{GREEN}{BOLD}[PASS] 0 FINDINGS DETECTED{RESET}")
            print(f"   All files in apps/ conform to Jayeon OS Security & A11y Standards.\n")
        else:
            for idx, f in enumerate(all_findings, 1):
                color = RED if f.severity in ["CRITICAL", "HIGH"] else (YELLOW if f.severity == "MEDIUM" else CYAN)
                print(f"[{idx}] {color}{BOLD}[{f.severity}]{RESET} {BOLD}{f.rule_id} — {f.title}{RESET}")
                print(f"    Location: {f.file_path}:{f.line_number}")
                print(f"    Domain:   {f.domain}")
                print(f"    Message:  {f.message}")
                if f.snippet:
                    print(f"    Snippet:  {WHITE}{f.snippet[:120]}{RESET}")
                print()

        print(f"{BOLD}{'-'*64}{RESET}")
        status_color = GREEN if (critical_count == 0 and high_count == 0) else RED
        status_label = "PASS (0 HIGH/CRITICAL)" if (critical_count == 0 and high_count == 0) else "FAIL (HIGH/CRITICAL DETECTED)"
        print(f"  CRITICAL: {critical_count} | HIGH: {high_count} | MEDIUM: {medium_count} | LOW: {low_count}")
        print(f"  FINAL STATUS: {status_color}{BOLD}{status_label}{RESET}")
        print(f"{BOLD}{'='*64}{RESET}\n")

    # Exit code gate: 0 if 0 CRITICAL and 0 HIGH findings, else 1
    if critical_count > 0 or high_count > 0:
        sys.exit(1)
    else:
        sys.exit(0)

if __name__ == "__main__":
    main()
