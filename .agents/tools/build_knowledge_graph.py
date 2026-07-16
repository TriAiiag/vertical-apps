"""
build_knowledge_graph.py
========================
PURPOSE:
  Builds a structured knowledge graph from the Jayeon OS codebase and session
  transcripts, storing BOTH:
  1. RELATIONS — "File A imports File B", "Pattern X violates Domain 3",
                 "Fix Y resolves FindingEntry Z", "Eval W catches Pattern X"
  2. CHAIN-OF-THOUGHT — the step-by-step reasoning that led to each fix,
                         stored alongside the entities it connects

WHY RELATIONS MATTER FOR DISTILLATION:
  Standard distillation trains on (input → output) pairs.
  Relational distillation trains on (input + context_graph → output).
  
  The difference: when an AI sees "add auth to companion/chat", a graph tells it:
    - companion/chat IMPORTS ai-clients (so auth must happen BEFORE AI call)
    - companion/chat SHARES_PATTERN_WITH companion/route (check that too)
    - AUTH_GUARD pattern RESOLVES companion-chat-anon-access (known finding)
    - eval_all_api_routes_have_auth_guard CATCHES this pattern
  
  This context makes the AI reason like an expert who knows the codebase,
  not a model guessing from the task description alone.

OUTPUT:
  .agents/training_data/
    knowledge_graph.jsonl  — all (subject, relation, object, cot) triples
    graph_index.json       — fast lookup: entity → all relations
    graph_stats.json       — coverage metrics

RELATION TYPES USED:
  File relations:
    IMPORTS              — file A imports from file B
    CALLS_API            — component A calls API route B
    SHARES_PATTERN_WITH  — A and B have the same anti-pattern
    GUARD_REQUIRED_BY    — route A requires guard function from B
  
  Pattern → Domain:
    VIOLATES             — pattern X violates catch-pattern domain N
    CAUGHT_BY            — pattern X is caught by eval E
  
  Task → Outcome:
    RESOLVES             — fix F resolves finding entry G
    REQUIRED_TIER        — task T required tier (L1/L2/L3)
    INTRODUCED_BY        — pattern P was introduced by change C
  
  CoT → Everything:
    COT_REASONING        — the reasoning trace that led to (subject, relation, object)
    COT_EVIDENCE         — the oracle output that confirmed the relation
"""

import json
import re
import subprocess
from pathlib import Path
from dataclasses import dataclass, asdict
from typing import List, Optional, Dict, Set
from datetime import datetime

# ── CONFIG ──────────────────────────────────────────────────────────────────
APPS_DIR = Path(r"c:\Users\srami\TriAiiag_Jayeon_oS\apps")
AGENTS_DIR = Path(r"c:\Users\srami\TriAiiag_Jayeon_oS\.agents")
TRANSCRIPT_DIR = Path(r"C:\Users\srami\.gemini\antigravity\brain")
OUTPUT_DIR = AGENTS_DIR / "training_data"
OUTPUT_DIR.mkdir(exist_ok=True)

# Known catch-pattern domains (for relation tagging)
CATCH_PATTERN_DOMAINS = {
    1: "authentication",
    2: "data-exposure",
    3: "resilience",
    4: "gdpr-privacy",
    5: "accessibility",
    6: "i18n",
    7: "performance",
    8: "error-boundaries",
    9: "input-validation",
    10: "ux-state-management",
    11: "auth-state-visibility",
}

# Known security guard functions (for GUARD_REQUIRED_BY relations)
GUARD_FUNCTIONS = [
    "requireAdminSession", "requireFarmerSession", "requireCustomerSession",
    "requireRole", "requireCronSecret", "requireReviewerSession",
    "hasAdminSession", "verifyAdminSession",
]


@dataclass
class KnowledgeTriple:
    """A single (subject, relation, object) with CoT and evidence."""
    subject: str           # e.g. "companion/chat/route.ts"
    relation: str          # e.g. "VIOLATES"
    object: str            # e.g. "domain:authentication"
    cot_reasoning: str     # Why this relation exists — the chain of thought
    cot_evidence: str      # Machine evidence that confirms it (grep, view_file, oracle)
    source: str            # "static-analysis" | "transcript-extraction" | "manual"
    confidence: float      # 0.0-1.0
    timestamp: str
    session_id: Optional[str] = None
    tags: List[str] = None

    def __post_init__(self):
        if self.tags is None:
            self.tags = []


# ── STATIC ANALYSIS: Build file import graph ────────────────────────────────

def extract_import_relations(apps_dir: Path) -> List[KnowledgeTriple]:
    """
    Scans all TypeScript files and extracts IMPORTS relations.
    These form the structural backbone of the knowledge graph.
    
    Example triple:
      subject: "os-gateway/api/companion/chat/route.ts"
      relation: "IMPORTS"
      object: "os-gateway/lib/ai/ai-clients.ts"
      cot_reasoning: "companion/chat imports ai-clients for AI model calls.
                      Any auth guard must be applied BEFORE the AI client is invoked."
      cot_evidence: "import { directDeepSeekFetch } from '@/lib/ai/ai-clients' at line 3"
    """
    triples = []
    ts_files = list(apps_dir.rglob("*.ts")) + list(apps_dir.rglob("*.tsx"))
    
    for f in ts_files:
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        
        rel_path = str(f.relative_to(apps_dir)).replace("\\", "/")
        
        # Extract import statements
        imports = re.findall(r"from\s+['\"](@/[^'\"]+|\.\.?/[^'\"]+)['\"]", content)
        for imp in imports:
            # Normalize @/ aliases to lib/ paths
            resolved = imp.replace("@/", "os-gateway/src/")
            
            cot = (
                f"'{rel_path}' imports '{imp}'. "
                f"Any changes to '{imp}' may break '{rel_path}'. "
                f"During integration auditing, both files must be checked."
            )
            
            # Add extra reasoning for security-critical imports
            extra_context = ""
            if "route-guards" in imp:
                extra_context = " CRITICAL: This file uses auth guards. Changes to route-guards.ts directly affect this file's security contract."
            elif "supabase" in imp:
                extra_context = " DATA: This file has direct DB access. Check for service_role_key usage."
            elif "ai-clients" in imp or "anthropic" in imp or "gemini" in imp:
                extra_context = " AI_COST: This file makes AI API calls. Auth guards must appear BEFORE any AI client invocation."
            
            triples.append(KnowledgeTriple(
                subject=rel_path,
                relation="IMPORTS",
                object=resolved,
                cot_reasoning=cot + extra_context,
                cot_evidence=f"Static analysis: import statement found in {rel_path}",
                source="static-analysis",
                confidence=1.0,
                timestamp=datetime.now().isoformat(),
            ))
    
    return triples


def extract_api_call_relations(apps_dir: Path) -> List[KnowledgeTriple]:
    """
    Finds CALLS_API relations — which client components call which API routes.
    
    Example triple:
      subject: "JayeoneOS-Customer/hooks/useCustomerApp.ts"
      relation: "CALLS_API"  
      object: "os-gateway/api/orders/route.ts"
      cot_reasoning: "useCustomerApp calls /api/orders. If auth is added to that route,
                      the hook's fetch must also send the Authorization header."
    """
    triples = []
    client_files = (
        list((apps_dir / "JayeoneOS-Customer").rglob("*.ts")) +
        list((apps_dir / "JayeoneOS-Customer").rglob("*.tsx")) +
        list((apps_dir / "JayeoneOS-Native").rglob("*.ts")) +
        list((apps_dir / "JayeoneOS-Native").rglob("*.tsx"))
    )
    
    for f in client_files:
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        
        rel_path = str(f.relative_to(apps_dir)).replace("\\", "/")
        
        # Find API calls
        api_calls = re.findall(r"""[`'"](/api/[^`'"?\s]+)""", content)
        for api_path in set(api_calls):
            # Try to find the corresponding route.ts
            route_file = f"os-gateway/src/app{api_path}/route.ts"
            
            # Check if the call has Authorization header
            has_auth = bool(re.search(
                rf"""['"]{re.escape(api_path)}['"'].*?Authorization""",
                content, re.DOTALL
            ))
            
            cot = (
                f"'{rel_path}' calls API endpoint '{api_path}'. "
                f"Auth header present: {has_auth}. "
                + ("" if has_auth else
                   f"If '{api_path}/route.ts' requires authentication, this hook MUST send an Authorization header. ")
                + f"Corresponds to route file: '{route_file}'."
            )
            
            triples.append(KnowledgeTriple(
                subject=rel_path,
                relation="CALLS_API",
                object=route_file,
                cot_reasoning=cot,
                cot_evidence=f"Static analysis: fetch('{api_path}') found in {rel_path}",
                source="static-analysis",
                confidence=0.9,
                timestamp=datetime.now().isoformat(),
                tags=[] if has_auth else ["MISSING_AUTH_HEADER"],
            ))
    
    return triples


def extract_guard_relations(apps_dir: Path) -> List[KnowledgeTriple]:
    """
    Finds GUARD_REQUIRED_BY relations — which routes use which guard functions.
    
    Example triple:
      subject: "os-gateway/api/companion/chat/route.ts"
      relation: "GUARD_REQUIRED_BY"
      object: "os-gateway/lib/security/route-guards.ts::requireFarmerSession"
    """
    triples = []
    route_files = list((apps_dir / "os-gateway").rglob("**/route.ts"))
    
    for f in route_files:
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        
        rel_path = str(f.relative_to(apps_dir)).replace("\\", "/")
        
        guards_used = [g for g in GUARD_FUNCTIONS if g in content]
        
        if guards_used:
            for guard in guards_used:
                triples.append(KnowledgeTriple(
                    subject=rel_path,
                    relation="GUARD_REQUIRED_BY",
                    object=f"os-gateway/src/lib/security/route-guards.ts::{guard}",
                    cot_reasoning=(
                        f"'{rel_path}' uses '{guard}' as its authentication gate. "
                        f"If route-guards.ts changes the signature or behavior of '{guard}', "
                        f"this route must be reviewed and potentially updated. "
                        f"This relation is critical for integration auditing."
                    ),
                    cot_evidence=f"Static analysis: '{guard}(' found in {rel_path}",
                    source="static-analysis",
                    confidence=1.0,
                    timestamp=datetime.now().isoformat(),
                    tags=["security", "auth"],
                ))
        else:
            # Route has NO guard — this is a potential finding
            # Check if it should be public
            is_likely_public = any(p in rel_path for p in [
                "/public/", "/health", "/onboard", "/geo-cache",
                "/admin/auth", "/cron/", "/webhook", "/sms-ingest",
                "/test-hardening", "/whisper/", "/kb/",
            ])
            
            if not is_likely_public:
                triples.append(KnowledgeTriple(
                    subject=rel_path,
                    relation="MISSING_GUARD",
                    object="os-gateway/src/lib/security/route-guards.ts",
                    cot_reasoning=(
                        f"'{rel_path}' has NO authentication guard and is not in the known-public list. "
                        f"This route is reachable by any caller without authentication. "
                        f"Risk: data exposure, cost abuse, identity spoofing. "
                        f"Required action: add require*Session as the first handler statement."
                    ),
                    cot_evidence=f"Static analysis: none of {GUARD_FUNCTIONS} found in {rel_path}",
                    source="static-analysis",
                    confidence=0.85,
                    timestamp=datetime.now().isoformat(),
                    tags=["security", "FINDING", "PENDING"],
                ))
    
    return triples


def extract_pattern_domain_relations() -> List[KnowledgeTriple]:
    """
    Creates VIOLATES relations between known anti-patterns and their domains.
    These are hand-coded from catch-patterns.md — they represent the semantic
    mapping that makes the knowledge graph searchable by domain.
    """
    return [
        KnowledgeTriple(
            subject="pattern:missing-auth-guard",
            relation="VIOLATES",
            object="domain:authentication",
            cot_reasoning=(
                "A route without a require*Session call is unauthenticated. "
                "Catch-pattern domain 1: ALL non-public routes must call a session guard. "
                "The guard extracts the user from the JWT and makes identity available. "
                "Without it, farmer_id or admin claims from the request body can be spoofed."
            ),
            cot_evidence="catch-patterns.md Domain 1: Authentication",
            source="manual",
            confidence=1.0,
            timestamp=datetime.now().isoformat(),
            tags=["security", "domain:1"],
        ),
        KnowledgeTriple(
            subject="pattern:missing-auth-guard",
            relation="CAUGHT_BY",
            object="eval:eval_all_api_routes_have_auth_guard",
            cot_reasoning=(
                "The eval_all_api_routes_have_auth_guard probe greps every route.ts "
                "for require*Session calls. Zero missing = PASS. "
                "This eval is the machine-verifiable form of the authentication domain rule."
            ),
            cot_evidence="jayeon_evals.py::eval_all_api_routes_have_auth_guard",
            source="manual",
            confidence=1.0,
            timestamp=datetime.now().isoformat(),
            tags=["eval", "security"],
        ),
        KnowledgeTriple(
            subject="pattern:body-identity-trust",
            relation="VIOLATES",
            object="domain:authentication",
            cot_reasoning=(
                "Trusting farmer_id or user_id from the request body violates the "
                "architecture tenet: identity MUST come from authResult.user.id (JWT). "
                "Body parameters can be spoofed by any caller. "
                "The JWT is cryptographically signed by Supabase and cannot be forged."
            ),
            cot_evidence=".architecture-tenets.md: Route Guard Contract",
            source="manual",
            confidence=1.0,
            timestamp=datetime.now().isoformat(),
            tags=["security", "domain:1", "architecture"],
        ),
        KnowledgeTriple(
            subject="pattern:technical-error-message",
            relation="VIOLATES",
            object="domain:ux-state-management",
            cot_reasoning=(
                "User-facing error messages containing 'Internal Server Error', "
                "'ECONNREFUSED', 'Failed to fetch', or 'Sovereign Gateway' expose "
                "internal implementation details. Catch-pattern domain 10 requires "
                "all error states to show human-readable, actionable messages. "
                "Rule: the user should NEVER see a status code or stack detail."
            ),
            cot_evidence="catch-patterns.md Domain 10: UX State Management",
            source="manual",
            confidence=1.0,
            timestamp=datetime.now().isoformat(),
            tags=["ux", "domain:10"],
        ),
        KnowledgeTriple(
            subject="pattern:technical-error-message",
            relation="CAUGHT_BY",
            object="eval:eval_error_states_are_user_friendly",
            cot_reasoning=(
                "eval_error_states_are_user_friendly greps UI files for technical "
                "strings like 'Sovereign Gateway', 'Internal Server Error', 'Failed to fetch'. "
                "Zero findings = PASS. Covers JayeoneOS-Customer and JayeoneOS-Native only "
                "(server-side route.ts files are excluded — those are logs, not user UI)."
            ),
            cot_evidence="jayeon_evals.py::eval_error_states_are_user_friendly",
            source="manual",
            confidence=1.0,
            timestamp=datetime.now().isoformat(),
            tags=["eval", "ux"],
        ),
        KnowledgeTriple(
            subject="pattern:bare-fetch-without-retry",
            relation="VIOLATES",
            object="domain:resilience",
            cot_reasoning=(
                "Using fetch() directly in hooks without fetchWithRetry means "
                "temporary network blips cause permanent failures. "
                "Jayeon farmers use 2G/3G networks with high packet loss. "
                "Catch-pattern domain 3 requires all hooks to use fetchWithRetry. "
                "The retry wrapper has exponential backoff and handles offline gracefully."
            ),
            cot_evidence="catch-patterns.md Domain 3: Resilience",
            source="manual",
            confidence=1.0,
            timestamp=datetime.now().isoformat(),
            tags=["resilience", "domain:3"],
        ),
        KnowledgeTriple(
            subject="pattern:service-role-key-in-client",
            relation="VIOLATES",
            object="domain:data-exposure",
            cot_reasoning=(
                "SERVICE_ROLE_KEY bypasses all Row-Level Security in Supabase. "
                "If it appears in any client bundle (JayeoneOS-Customer or JayeoneOS-Native), "
                "any user with browser dev tools can extract it and access all farmer data. "
                "Catch-pattern domain 2: SERVICE_ROLE_KEY must ONLY exist in os-gateway."
            ),
            cot_evidence="catch-patterns.md Domain 2: Data Exposure",
            source="manual",
            confidence=1.0,
            timestamp=datetime.now().isoformat(),
            tags=["security", "domain:2"],
        ),
    ]


def extract_findings_relations(new_findings_path: Path) -> List[KnowledgeTriple]:
    """
    Reads NEW_FINDINGS.md and creates RESOLVES relations.
    Each finding entry → the fix that was applied → the eval that now catches it.
    """
    triples = []
    try:
        content = new_findings_path.read_text(encoding="utf-8", errors="ignore")
    except Exception:
        return []
    
    # Simple extraction — find ## entries
    entries = re.findall(
        r'## (\d{4}-\d{2}-\d{2}) — (.+?)\n(.*?)(?=\n## |\Z)',
        content, re.DOTALL
    )
    
    for date, title, body in entries:
        if "TEMPLATE" in title:
            continue
        
        # Extract key fields
        where = re.search(r"- Where: (.+)", body)
        why = re.search(r"- Why it matters: (.+)", body)
        fix = re.search(r"- Fix applied: (.+)", body)
        eval_ref = re.search(r"- Suggested eval probe: (.+)", body)
        
        if where and fix:
            finding_id = f"finding:{date}-{title.lower().replace(' ', '-')[:30]}"
            fix_desc = fix.group(1).strip()
            
            triples.append(KnowledgeTriple(
                subject=f"fix:{fix_desc[:50]}",
                relation="RESOLVES",
                object=finding_id,
                cot_reasoning=(
                    f"Finding '{title}' (logged {date}) was resolved by: {fix_desc}. "
                    + (f"Location: {where.group(1).strip()}. " if where else "")
                    + (f"Impact: {why.group(1).strip()}." if why else "")
                ),
                cot_evidence=f"NEW_FINDINGS.md entry: {date} — {title}",
                source="transcript-extraction",
                confidence=0.95,
                timestamp=datetime.now().isoformat(),
                tags=["finding", "resolved" if "EVAL-ADDED" in body else "pending"],
            ))
            
            if eval_ref:
                triples.append(KnowledgeTriple(
                    subject=finding_id,
                    relation="CAUGHT_BY",
                    object=f"eval:{eval_ref.group(1).strip()}",
                    cot_reasoning=(
                        f"The finding '{title}' is now detectable by the eval: "
                        f"{eval_ref.group(1).strip()}. "
                        f"Future sessions where this pattern re-appears will automatically fail the eval."
                    ),
                    cot_evidence=f"NEW_FINDINGS.md Suggested eval probe field",
                    source="transcript-extraction",
                    confidence=0.9,
                    timestamp=datetime.now().isoformat(),
                    tags=["finding", "eval"],
                ))
    
    return triples


# ── TRANSCRIPT EXTRACTION: CoT from sessions ────────────────────────────────

def extract_cot_from_transcripts(transcript_dir: Path) -> List[KnowledgeTriple]:
    """
    Extracts TASK→REASONING relations from session transcripts.
    These capture the chain-of-thought reasoning behind each decision,
    paired with the entities those decisions affected.
    
    This is the most valuable data for distillation — it teaches the model
    to reason about WHY, not just WHAT.
    """
    triples = []
    
    for conv_dir in transcript_dir.iterdir():
        if not conv_dir.is_dir():
            continue
        
        transcript = conv_dir / ".system_generated" / "logs" / "transcript_full.jsonl"
        if not transcript.exists():
            continue
        
        session_id = conv_dir.name
        
        try:
            lines = transcript.read_text(encoding="utf-8", errors="ignore").splitlines()
        except Exception:
            continue
        
        current_task = None
        
        for line in lines:
            try:
                step = json.loads(line)
            except json.JSONDecodeError:
                continue
            
            if step.get("type") == "USER_INPUT":
                current_task = step.get("content", "").strip()
            
            elif step.get("type") == "PLANNER_RESPONSE" and current_task:
                response = step.get("content", "")
                if not response or len(response) < 200:
                    continue
                
                # Look for tier classification — highest-value CoT signal
                tier_match = re.search(
                    r"(Classifying as |Auto-trigger: |L[123] —|L[123] task)(.*?)(?:\.|$)",
                    response, re.IGNORECASE
                )
                
                # Look for file mentions
                file_mentions = re.findall(
                    r"([\w\-/]+/(?:route|hooks?|component|service|lib|utils?)[\w\-/]*\.tsx?)",
                    response
                )
                
                # Look for domain references
                domain_mentions = re.findall(
                    r"(?:catch-pattern|domain)\s+(\d+|: \w+)",
                    response, re.IGNORECASE
                )
                
                # Look for oracle evidence
                evidence_match = re.search(
                    r"(exit code 0|PASS|0 findings|eval.*12/12|tsc.*clean)",
                    response, re.IGNORECASE
                )
                
                if tier_match and file_mentions:
                    for f_mention in file_mentions[:5]:  # Cap at 5 files per response
                        triples.append(KnowledgeTriple(
                            subject=f"task:{current_task[:60]}",
                            relation="REQUIRED_REASONING_FOR",
                            object=f"file:{f_mention}",
                            cot_reasoning=response[:800],  # First 800 chars = the reasoning
                            cot_evidence=evidence_match.group(0) if evidence_match else "No oracle found",
                            source="transcript-extraction",
                            confidence=0.8,
                            timestamp=datetime.now().isoformat(),
                            session_id=session_id,
                            tags=(
                                ["tier:L3"] if "L3" in (tier_match.group(0) if tier_match else "") else
                                ["tier:L2"] if "L2" in (tier_match.group(0) if tier_match else "") else
                                ["tier:L1"]
                            ) + [f"domain:{d}" for d in domain_mentions],
                        ))
                
                current_task = None
    
    return triples


# ── MAIN ────────────────────────────────────────────────────────────────────

def build_index(triples: List[KnowledgeTriple]) -> Dict[str, List[dict]]:
    """Build a fast lookup index: entity → all relations."""
    index: Dict[str, List[dict]] = {}
    for t in triples:
        for entity in [t.subject, t.object]:
            if entity not in index:
                index[entity] = []
            index[entity].append({
                "relation": t.relation,
                "counterpart": t.object if entity == t.subject else t.subject,
                "direction": "outgoing" if entity == t.subject else "incoming",
                "confidence": t.confidence,
                "tags": t.tags,
            })
    return index


def main():
    print("Building Jayeon OS Knowledge Graph...")
    print("=" * 50)
    
    all_triples: List[KnowledgeTriple] = []
    
    # Static analysis
    print("  [1/5] Extracting import relations...")
    imports = extract_import_relations(APPS_DIR)
    all_triples.extend(imports)
    print(f"        {len(imports)} IMPORTS relations")
    
    print("  [2/5] Extracting API call relations...")
    api_calls = extract_api_call_relations(APPS_DIR)
    all_triples.extend(api_calls)
    print(f"        {len(api_calls)} CALLS_API relations")
    
    print("  [3/5] Extracting guard relations...")
    guards = extract_guard_relations(APPS_DIR)
    all_triples.extend(guards)
    missing = [t for t in guards if t.relation == "MISSING_GUARD"]
    print(f"        {len(guards)} guard relations ({len(missing)} MISSING_GUARD findings)")
    
    # Manual / protocol relations
    print("  [4/5] Adding pattern-domain relations...")
    patterns = extract_pattern_domain_relations()
    all_triples.extend(patterns)
    
    findings = extract_findings_relations(AGENTS_DIR / "NEW_FINDINGS.md")
    all_triples.extend(findings)
    print(f"        {len(patterns) + len(findings)} protocol relations")
    
    # Transcript CoT extraction
    print("  [5/5] Extracting CoT from session transcripts...")
    cot_triples = extract_cot_from_transcripts(TRANSCRIPT_DIR)
    all_triples.extend(cot_triples)
    print(f"        {len(cot_triples)} CoT reasoning traces")
    
    # Write knowledge graph
    graph_path = OUTPUT_DIR / "knowledge_graph.jsonl"
    with open(graph_path, "w", encoding="utf-8") as f:
        for triple in all_triples:
            f.write(json.dumps(asdict(triple), ensure_ascii=False) + "\n")
    
    # Write index
    index = build_index(all_triples)
    index_path = OUTPUT_DIR / "graph_index.json"
    index_path.write_text(json.dumps(index, indent=2, ensure_ascii=False))
    
    # Write stats
    relation_counts = {}
    tag_counts = {}
    for t in all_triples:
        relation_counts[t.relation] = relation_counts.get(t.relation, 0) + 1
        for tag in (t.tags or []):
            tag_counts[tag] = tag_counts.get(tag, 0) + 1
    
    security_findings = [t for t in all_triples if t.relation == "MISSING_GUARD"]
    
    stats = {
        "total_triples": len(all_triples),
        "unique_entities": len(index),
        "relation_distribution": relation_counts,
        "tag_distribution": tag_counts,
        "security_findings_found": len(security_findings),
        "cot_traces_captured": len(cot_triples),
        "files_mapped": {
            "with_guards": len([t for t in all_triples if t.relation == "GUARD_REQUIRED_BY"]),
            "missing_guards": len(security_findings),
            "with_api_calls": len([t for t in all_triples if t.relation == "CALLS_API"]),
        }
    }
    
    stats_path = OUTPUT_DIR / "graph_stats.json"
    stats_path.write_text(json.dumps(stats, indent=2))
    
    print("\n" + "=" * 50)
    print("KNOWLEDGE GRAPH SUMMARY")
    print("=" * 50)
    print(f"Total triples:        {stats['total_triples']}")
    print(f"Unique entities:      {stats['unique_entities']}")
    print(f"CoT traces:           {stats['cot_traces_captured']}")
    print(f"Security findings:    {stats['security_findings_found']} routes missing guards")
    print(f"\nRelation breakdown:")
    for rel, count in sorted(relation_counts.items(), key=lambda x: -x[1]):
        print(f"  {rel:<30} {count}")
    
    if security_findings:
        print(f"\n{'!'*50}")
        print("SECURITY FINDINGS (MISSING_GUARD relations):")
        for t in security_findings:
            print(f"  {t.subject}")
        print(f"  -> Add require*Session to these {len(security_findings)} routes")
        print(f"{'!'*50}")
    
    print(f"\nFiles written to: {OUTPUT_DIR}")
    print(f"  knowledge_graph.jsonl  — {len(all_triples)} triples with CoT")
    print(f"  graph_index.json       — fast entity lookup")
    print(f"  graph_stats.json       — coverage metrics")
    
    print("\nHOW TO USE FOR DISTILLATION:")
    print("  When fine-tuning, include the graph_index.json as retrieval context.")
    print("  For each training example, query: graph_index[file_mentioned_in_task]")
    print("  Prepend the related triples to the system prompt as context.")
    print("  This teaches the student model WHY each change matters, not just WHAT to change.")


if __name__ == "__main__":
    main()
