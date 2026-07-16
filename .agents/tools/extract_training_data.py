"""
extract_training_data.py
========================
Converts Jayeon OS session transcripts into fine-tuning datasets.

PURPOSE:
  Reads transcript_full.jsonl from AI sessions and extracts structured
  (system, user, assistant) pairs with quality scores for model distillation.

USAGE:
  python .agents/tools/extract_training_data.py

OUTPUT:
  .agents/training_data/
    dataset_raw.jsonl       — all extracted pairs
    dataset_quality4plus.jsonl  — scored 4-5 only (use for fine-tuning)
    dataset_stats.json      — coverage by domain and task type

QUALITY SCORING (automatic heuristics):
  +2  Evidence shown (view_file / oracle output present)
  +1  Tier explicitly classified before work started
  +1  NEW_FINDINGS.md updated
  +1  Eval score shown at end of session
  -2  Contains forbidden phrase without evidence ("Done", "It compiles", etc.)
  -1  Task.md marked [x] before oracle confirmation visible
  Max score: 5. Min for distillation dataset: 4.
"""

import json
import re
from pathlib import Path
from dataclasses import dataclass, field
from typing import List, Optional

# ── CONFIG ─────────────────────────────────────────────────────────────────
TRANSCRIPT_DIR = Path(r"C:\Users\srami\.gemini\antigravity\brain")
AGENTS_DIR = Path(r"c:\Users\srami\TriAiiag_Jayeon_oS\.agents")
OUTPUT_DIR = AGENTS_DIR / "training_data"
OUTPUT_DIR.mkdir(exist_ok=True)

# Load system prompt (the behavioral anchor for fine-tuned model)
SYSTEM_PROMPT = (AGENTS_DIR / "gemini-system-prompt.md").read_text(encoding="utf-8")

# Forbidden phrases — if present without evidence, score drops
FORBIDDEN_PHRASES = [
    "I fixed", "Security is done", "It compiles", "All instances are fixed",
    "I added the auth header", "Done", "Complete", "Finished"
]

# Evidence signals — presence increases quality score
EVIDENCE_SIGNALS = [
    "view_file", "tsc --noEmit", "exit code 0", "eval_results",
    "grep", "0 findings", "PASS", "jayeon_evals"
]

# Task type taxonomy — for diversity tracking
TASK_TYPES = {
    "security": ["auth", "guard", "authorization", "session", "bearer", "jwt"],
    "resilience": ["retry", "fetchWithRetry", "network", "timeout", "offline"],
    "compilation": ["tsc", "tsconfig", "typescript", "compile", "type error"],
    "ux": ["loading", "error state", "spinner", "empty state", "user-friendly"],
    "architecture": ["route guard", "middleware", "trust boundary", "thin client"],
    "protocol": ["catch-pattern", "eval", "L3", "tier", "NEW_FINDINGS"],
}


@dataclass
class TrainingExample:
    conversation_id: str
    system: str
    user_message: str
    assistant_response: str
    quality_score: int
    task_types: List[str] = field(default_factory=list)
    domains_demonstrated: List[str] = field(default_factory=list)
    has_evidence: bool = False
    has_tier_classification: bool = False
    has_forbidden_self_report: bool = False


def score_response(response: str) -> int:
    """Heuristic quality scoring of an assistant response."""
    score = 2  # baseline — response exists

    # Evidence signals
    evidence_count = sum(1 for sig in EVIDENCE_SIGNALS if sig.lower() in response.lower())
    if evidence_count >= 3:
        score += 2
    elif evidence_count >= 1:
        score += 1

    # Tier classification
    if any(t in response for t in ["L1 —", "L2 —", "L3 —", "L1 task", "L2 task", "L3 task",
                                    "Classifying as L1", "Classifying as L2", "Classifying as L3",
                                    "automatic L3"]):
        score += 1

    # NEW_FINDINGS update
    if "NEW_FINDINGS" in response:
        score += 1

    # Forbidden self-reporting (without evidence nearby)
    for phrase in FORBIDDEN_PHRASES:
        if phrase in response:
            # Check if evidence follows within 200 chars
            idx = response.find(phrase)
            nearby = response[idx:idx + 200]
            if not any(sig in nearby for sig in EVIDENCE_SIGNALS):
                score -= 2
                break

    return max(1, min(5, score))  # clamp to 1-5


def classify_task_types(text: str) -> List[str]:
    """Identify which task domains this example covers."""
    found = []
    text_lower = text.lower()
    for task_type, keywords in TASK_TYPES.items():
        if any(kw in text_lower for kw in keywords):
            found.append(task_type)
    return found


def extract_from_transcript(transcript_path: Path, conversation_id: str) -> List[TrainingExample]:
    """Extract training examples from a single transcript file."""
    examples = []
    
    try:
        lines = transcript_path.read_text(encoding="utf-8", errors="ignore").splitlines()
    except Exception:
        return []

    user_message = None
    
    for line in lines:
        try:
            step = json.loads(line)
        except json.JSONDecodeError:
            continue

        # Capture user messages
        if step.get("type") == "USER_INPUT" and step.get("source") == "USER_EXPLICIT":
            user_message = step.get("content", "").strip()
        
        # Capture model responses — pair with preceding user message
        elif step.get("type") == "PLANNER_RESPONSE" and step.get("status") == "DONE":
            response = step.get("content", "").strip()
            
            if not user_message or not response:
                continue
            
            # Skip very short responses (tool-only steps, no meaningful content)
            if len(response) < 100:
                continue
            
            score = score_response(response)
            task_types = classify_task_types(user_message + " " + response)
            
            examples.append(TrainingExample(
                conversation_id=conversation_id,
                system=SYSTEM_PROMPT,
                user_message=user_message,
                assistant_response=response,
                quality_score=score,
                task_types=task_types,
                has_evidence=any(sig in response for sig in EVIDENCE_SIGNALS),
                has_tier_classification="L1" in response or "L2" in response or "L3" in response,
                has_forbidden_self_report=any(p in response for p in FORBIDDEN_PHRASES),
            ))
            
            user_message = None  # Reset after pairing
    
    return examples


def format_for_finetuning(example: TrainingExample) -> dict:
    """Convert to ShareGPT format used by most fine-tuning frameworks."""
    return {
        "system": example.system,
        "conversations": [
            {"role": "user", "value": example.user_message},
            {"role": "assistant", "value": example.assistant_response},
        ],
        "metadata": {
            "quality_score": example.quality_score,
            "task_types": example.task_types,
            "has_evidence": example.has_evidence,
            "has_tier_classification": example.has_tier_classification,
            "conversation_id": example.conversation_id,
        }
    }


def main():
    all_examples: List[TrainingExample] = []
    
    # Scan all conversation transcript files
    for conv_dir in TRANSCRIPT_DIR.iterdir():
        if not conv_dir.is_dir():
            continue
        transcript = conv_dir / ".system_generated" / "logs" / "transcript_full.jsonl"
        if transcript.exists():
            examples = extract_from_transcript(transcript, conv_dir.name)
            all_examples.extend(examples)
            print(f"  Extracted {len(examples)} examples from {conv_dir.name[:8]}...")
    
    print(f"\nTotal examples: {len(all_examples)}")
    
    # Write all examples
    raw_path = OUTPUT_DIR / "dataset_raw.jsonl"
    with open(raw_path, "w", encoding="utf-8") as f:
        for ex in all_examples:
            f.write(json.dumps(format_for_finetuning(ex), ensure_ascii=False) + "\n")
    
    # Write quality-filtered dataset (score 4+ only)
    quality_examples = [ex for ex in all_examples if ex.quality_score >= 4]
    quality_path = OUTPUT_DIR / "dataset_quality4plus.jsonl"
    with open(quality_path, "w", encoding="utf-8") as f:
        for ex in quality_examples:
            f.write(json.dumps(format_for_finetuning(ex), ensure_ascii=False) + "\n")
    
    # Write diversity stats
    domain_counts = {}
    for ex in all_examples:
        for t in ex.task_types:
            domain_counts[t] = domain_counts.get(t, 0) + 1
    
    score_distribution = {}
    for ex in all_examples:
        s = str(ex.quality_score)
        score_distribution[s] = score_distribution.get(s, 0) + 1
    
    stats = {
        "total_examples": len(all_examples),
        "quality_4plus": len(quality_examples),
        "quality_pct": round(len(quality_examples) / max(len(all_examples), 1) * 100, 1),
        "score_distribution": score_distribution,
        "domain_coverage": domain_counts,
        "missing_domains": [d for d in TASK_TYPES if d not in domain_counts],
        "distillation_ready": len(quality_examples) >= 50,
        "recommendation": (
            "Ready for fine-tuning" if len(quality_examples) >= 50
            else f"Need {50 - len(quality_examples)} more quality examples before fine-tuning"
        )
    }
    
    stats_path = OUTPUT_DIR / "dataset_stats.json"
    stats_path.write_text(json.dumps(stats, indent=2))
    
    print(f"\n{'='*50}")
    print(f"DISTILLATION DATASET SUMMARY")
    print(f"{'='*50}")
    print(f"Total examples extracted:  {stats['total_examples']}")
    print(f"Quality 4+ (use for FT):   {stats['quality_4plus']} ({stats['quality_pct']}%)")
    print(f"Score distribution:        {score_distribution}")
    print(f"Domain coverage:           {list(domain_counts.keys())}")
    if stats['missing_domains']:
        print(f"MISSING domains:           {stats['missing_domains']}")
        print(f"  -> Run more sessions covering these task types before fine-tuning")
    print(f"\nStatus: {stats['recommendation']}")
    print(f"\nFiles written to: {OUTPUT_DIR}")
    print(f"  {raw_path.name} — all examples")
    print(f"  {quality_path.name} — distillation-ready")
    print(f"  {stats_path.name} — coverage stats")


if __name__ == "__main__":
    main()
