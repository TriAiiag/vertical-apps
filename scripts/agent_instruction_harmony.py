#!/usr/bin/env python3
"""Agent instruction harmony checks (R445; dispatch #168 comment 7036658630).

Narrow, targeted tripwires for the AI-instruction reconciliation
(R443/R444 conflict matrix; Chair adjudication #168 comment 7036465816):

  T-ENTRY  entry-doc path resolution:
           E1 no numeric source-package refs (``N-NAME.md``) in PROTOCOL.md
           E2 no bare sibling filenames in .agents/AGENTS.md (must resolve
              from the repo root)
           E3 the canonical reference set resolves (positive check)
  T-VOCAB  legacy L1/L2/L3 task-tier vocabulary is allowed only inside
           banner-marked (superseded/historical) files. The end-user
           validation ladder in root AGENTS.md section 11 (L0..L6 table
           rows) is a different, canonical vocabulary and is exempt.
  T-MERGE  AI merge-execution instructions ("git merge") under
           .agents/git-protocol.md and .agents/skills/ are allowed only
           inside banner-marked files (human-owner merge authority).
  T-FRONT  the named superseded general-purpose skills carry a [LEGACY]
           frontmatter marker; the off-domain NeuroGolf skill carries an
           [OFF-DOMAIN] guard and is deliberately NOT marked legacy
           (Chair refinement #168/7036465816: targeted, not blanket).
  T-DUP    DB policy text (REVOKE EXECUTE ON / NUMERIC(19,4) /
           security_invoker) lives in one canonical file
           (.agents/AGENTS.md) plus at most two bounded shims
           (CLAUDE.md, .cursor/rules/database_engineering.mdc).
           security_invoker is scoped to the DB-policy file set because
           .agents/NEW_FINDINGS.md legitimately mentions the term in
           findings-log prose.
  T-COUNT  hardcoded eval score counts are absent from active entry docs
           (the sanctioned form is root AGENTS.md section 4's
           observed-at-SHA framing).

Deliberately narrow: this gate does NOT forbid current or future skills,
does not rewrite preserved historical text, and does not flag GitHub label
names (``ai/proposed`` ...), shorthand mentions, or docs-directory sibling
references — those are not path defects (false-red avoidance per the Chair's
O3 refinement).

Usage:  python3 scripts/agent_instruction_harmony.py [--root REPO_ROOT]
Exit:   0 = all checks pass; 1 = failures listed on stdout.
Stdlib only; runs on any checkout or extraction of the repository.
"""
import argparse
import re
import sys
from pathlib import Path

MARKERS = ("[LEGACY", "SUPERSEDED", "HISTORICAL SNAPSHOT")
FRONT_WINDOW = 25  # lines at top of file that may carry a banner marker

T_VOCAB_FILES = [
    "AGENTS.md", "CLAUDE.md", ".agents/AGENTS.md",
    ".agents/gemini-system-prompt.md", ".agents/gemini-session-start.md",
    ".agents/POCKET_CARD.md", "docs/ai-debate/HANDOFF-BRIEF.md",
    "docs/ai-debate/README.md",
    ".agents/skills/tiered-cognitive-loop/SKILL_AUTO.md",
    ".agents/skills/tiered-cognitive-loop/subagent_prompts/alignment-auditor.txt",
    ".agents/skills/tiered-cognitive-loop/subagent_prompts/fixer.txt",
    ".agents/skills/tiered-cognitive-loop/subagent_prompts/integration-auditor.txt",
]

T_COUNT_FILES = [
    ".agents/POCKET_CARD.md", ".agents/gemini-system-prompt.md",
    ".agents/gemini-session-start.md", "CLAUDE.md", ".agents/AGENTS.md",
]

SUPERSEDED_SKILLS = [
    ".agents/skills/tiered-cognitive-loop/SKILL.md",
    ".agents/skills/tiered-cognitive-loop/SKILL_AUTO.md",
    ".agents/skills/multi-hat-review/SKILL.md",
]
OFFDOMAIN_SKILL = ".agents/skills/neurogolf-solver/SKILL.md"

DUP_ALLOWED = {
    "CLAUDE.md", ".agents/AGENTS.md", ".cursor/rules/database_engineering.mdc",
}
DUP_POLICY_SET = DUP_ALLOWED | {".agents/rules/database_engineering.md"}

CANONICAL_REFS = [
    "AGENTS.md", "CLAUDE.md", ".agents/AGENTS.md",
    "docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md",
    "docs/ai-debate/PROTOCOL.md", "docs/ai-debate/HANDOFF-BRIEF.md",
    "docs/ai-debate/README.md", "docs/ai-debate/PROFESSIONAL-VALIDATION.md",
    "docs/ai-debate/TEMPLATES.md", "docs/ai-debate/ledger.md",
    ".agents/catch-patterns.md", ".agents/NEW_FINDINGS.md",
    ".agents/.architecture-tenets.md", ".agents/evals/jayeon_evals.py",
    ".agents/evals/eval_writer_guide.py",
    ".agents/datasets/distillation_trajectories.jsonl",
    ".github/PULL_REQUEST_TEMPLATE/ai-pr.md",
    ".github/PULL_REQUEST_TEMPLATE/default.md",
    "sca_v2.py", "task.md",
]

LADDER_ROW = re.compile(r"^\s*\|\s*L[0-6]\b")  # AGENTS.md §11 validation ladder
L_TIER = re.compile(r"\bL[123]\b")


def read(root, rel):
    return (root / rel).read_text(encoding="utf-8", errors="replace")


def marked(text):
    head = "\n".join(text.split("\n")[:FRONT_WINDOW])
    return any(m in head for m in MARKERS)


def frontmatter(text):
    if not text.startswith("---"):
        return ""
    parts = text.split("\n---", 2)
    if len(parts) < 2:
        return ""
    return parts[0][3:]


class Checker:
    def __init__(self):
        self.fails = []

    def fail(self, test, msg):
        self.fails.append(f"[{test}] {msg}")

    def t_entry(self, root):
        # E1: no numeric source-package references in PROTOCOL.md
        proto = read(root, "docs/ai-debate/PROTOCOL.md")
        for m in re.finditer(r"`([0-9]-[A-Z][A-Z0-9-]*\.md)`", proto):
            self.fail("T-ENTRY/E1",
                      f"docs/ai-debate/PROTOCOL.md references numeric "
                      f"source-package file `{m.group(1)}` (not in-repo)")
        # E2: bare sibling filenames in .agents/AGENTS.md must resolve from root
        agents_local = read(root, ".agents/AGENTS.md")
        stripped = re.sub(r"```.*?```", "", agents_local, flags=re.S)
        for m in re.finditer(r"`([^`\n]+)`", stripped):
            s = m.group(1).strip()
            if "/" in s or not re.fullmatch(r"[A-Za-z0-9._-]+\.(md|py|json)", s):
                continue
            if not (root / s).exists():
                self.fail("T-ENTRY/E2",
                          f".agents/AGENTS.md references `{s}` which does not "
                          f"resolve from the repo root")
        # E3: canonical reference set resolves
        for rel in CANONICAL_REFS:
            if not (root / rel).exists():
                self.fail("T-ENTRY/E3", f"canonical reference missing: {rel}")

    def t_vocab(self, root):
        for rel in T_VOCAB_FILES:
            p = root / rel
            if not p.exists():
                self.fail("T-VOCAB", f"scan-set file missing: {rel}")
                continue
            text = read(root, rel)
            is_marked = marked(text)
            for i, line in enumerate(text.split("\n"), 1):
                if LADDER_ROW.match(line):
                    continue  # validation-ladder row, canonical vocabulary
                if L_TIER.search(line) and not is_marked:
                    self.fail("T-VOCAB",
                              f"{rel}:{i} unmarked legacy tier vocabulary: "
                              f"{line.strip()[:90]}")

    def t_merge(self, root):
        targets = [root / ".agents/git-protocol.md"]
        skills = root / ".agents/skills"
        if skills.exists():
            targets.extend(sorted(skills.rglob("*")))
        for p in targets:
            if not p.is_file():
                continue
            text = p.read_text(encoding="utf-8", errors="replace")
            if "git merge" not in text:
                continue
            rel = p.relative_to(root).as_posix()
            if not marked(text):
                for i, line in enumerate(text.split("\n"), 1):
                    if "git merge" in line:
                        self.fail("T-MERGE",
                                  f"{rel}:{i} unsafeguarded merge-execution "
                                  f"instruction: {line.strip()[:90]}")

    def t_front(self, root):
        for rel in SUPERSEDED_SKILLS:
            p = root / rel
            if not p.exists():
                self.fail("T-FRONT", f"named superseded skill missing: {rel}")
                continue
            fm = frontmatter(read(root, rel))
            if not re.search(r"description:\s*\"?\[LEGACY", fm):
                self.fail("T-FRONT",
                          f"{rel} frontmatter description lacks [LEGACY] "
                          f"supersession marker")
        p = root / OFFDOMAIN_SKILL
        if not p.exists():
            self.fail("T-FRONT", f"off-domain skill missing: {OFFDOMAIN_SKILL}")
        else:
            text = read(root, OFFDOMAIN_SKILL)
            fm = frontmatter(text)
            if "[LEGACY" in fm:
                self.fail("T-FRONT",
                          f"{OFFDOMAIN_SKILL} must NOT be marked [LEGACY] "
                          f"(legitimate off-domain capability)")
            if not re.search(r"description:\s*\"?\[OFF-DOMAIN", fm):
                self.fail("T-FRONT",
                          f"{OFFDOMAIN_SKILL} frontmatter description lacks "
                          f"[OFF-DOMAIN] guard")
            if "vertical-apps" not in fm and "Jayeon OS" not in fm:
                self.fail("T-FRONT",
                          f"{OFFDOMAIN_SKILL} off-domain guard does not name "
                          f"the repository domain")

    def t_dup(self, root):
        text_files = [p for p in root.rglob("*")
                      if p.is_file() and p.suffix in (".md", ".mdc")
                      and ".git" not in p.parts]
        contents = {p.relative_to(root).as_posix():
                    p.read_text(encoding="utf-8", errors="replace")
                    for p in text_files}
        for needle in ("REVOKE EXECUTE ON", "NUMERIC(19,4)"):
            hits = sorted(rel for rel, t in contents.items() if needle in t)
            bad = [h for h in hits if h not in DUP_ALLOWED]
            for h in bad:
                self.fail("T-DUP",
                          f"policy string {needle!r} outside canonical+bounded"
                          f"-shim set: {h}")
        for rel in sorted(DUP_POLICY_SET):
            t = contents.get(rel, "")
            if "security_invoker" in t and rel not in DUP_ALLOWED:
                self.fail("T-DUP",
                          f"policy string 'security_invoker' outside "
                          f"canonical+bounded-shim set: {rel}")

    def t_count(self, root):
        pat = re.compile(r"\b\d{2,3}/\d{2,3}\b")
        for rel in T_COUNT_FILES:
            p = root / rel
            if not p.exists():
                continue
            for i, line in enumerate(read(root, rel).split("\n"), 1):
                if pat.search(line):
                    self.fail("T-COUNT",
                              f"{rel}:{i} hardcoded eval count: "
                              f"{line.strip()[:90]}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=None)
    args = ap.parse_args()
    if args.root:
        root = Path(args.root).resolve()
    elif (Path.cwd() / "AGENTS.md").exists():
        root = Path.cwd()
    else:
        root = Path(__file__).resolve().parent.parent
    if not (root / "AGENTS.md").exists():
        print(f"not a repository root: {root}")
        return 2

    c = Checker()
    c.t_entry(root)
    c.t_vocab(root)
    c.t_merge(root)
    c.t_front(root)
    c.t_dup(root)
    c.t_count(root)

    if c.fails:
        print(f"FAIL — {len(c.fails)} finding(s):")
        for f in c.fails:
            print(f"  - {f}")
        return 1
    print("PASS — all checks green "
          "(T-ENTRY, T-VOCAB, T-MERGE, T-FRONT, T-DUP, T-COUNT)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
