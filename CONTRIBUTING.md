# Contributing to Jayeon OS

Thank you for contributing to Jayeon OS! This guide outlines the development standards, Git workflow conventions, and verification requirements for contributing to this monorepo.

---

## 1. Environment Setup & Conventions

### Prerequisites
- Node.js 20+
- Python 3.11+
- Git

### Windows PowerShell Compatibility
If working on Windows PowerShell, avoid chaining multi-step terminal commands with `&&` (e.g., `git add -A && git commit`). PowerShell 5.1 treats `&&` as a syntax error.
Instead, run commands sequentially or use npm scripts:
```bash
npm run git:add
npm run git:commit -- -m "feat(scope): your description"
```

---

## 2. Git Workflow & Commit Guidelines

### Branch Naming
- `feat/feature-name` — New features or feature enhancements
- `fix/bug-description` — Bug fixes and security patches
- `chore/task-name` — Maintenance, dependencies, or docs

### Commit Message Format
Follow Conventional Commits format:
```text
<type>(<scope>): <short description>
```
Examples:
- `feat(checkout): add idempotent cart checkout handler`
- `fix(security): resolve RLS policy leakage on profiles`
- `chore(deps): pin shared-logic package to 1.0.0`

---

## 3. Pre-Commit Hooks & Bypass Policy

### Automatic Pre-Commit Checks
When you commit, Husky runs automated checks:
1. **Orchestrator Audit** (if orchestrator files are changed)
2. **ESLint** (scoped to staged files via `lint-staged`)
3. **Inventory Regeneration** (runs asynchronously post-commit)

### `--no-verify` Usage Policy
The `--no-verify` flag bypasses all local pre-commit checks.
- ❌ **Forbidden:** Using `--no-verify` to bypass failing lint errors or unverified code.
- ✅ **Permitted:** Emergency workflow bypass when pre-commit scripts hang or fail due to local environment issues, **ONLY IF**:
  1. `npm run validate` and `python .agents/evals/jayeon_evals.py` have been run manually and pass cleanly.
  2. The reason for bypassing is documented in the commit message or PR description.

---

## 4. Verification Pipeline

Before opening a PR, ensure all local checks pass:

```bash
# Run full workspace validation
npm run validate

# Run behavioral eval suite
python .agents/evals/jayeon_evals.py

# Check TypeScript across all apps
npx tsc --noEmit
```

All Pull Requests trigger the GitHub Actions workflow (`.github/workflows/eval.yml`), which validates code quality before merging.

---

## 5. How to Know the Workflow is Working

We measure workflow health by outcomes, not by whether documents exist.

| Metric | How to Measure | Target |
|--------|---------------|--------|
| Bugs found in review not caught by CI | Count per PR | Trending ↓ |
| PRs that pass CI on first push | % of PRs | > 80% |
| Time from bug found → eval probe added | Days | < 1 day |
| `five_moves.md` written per task | Count in PR | 1 per task |
| Concurrent test failures in last 10 PRs | CI results | 0 |
| Oracle score | `python .agents/evals/jayeon_evals.py` | 43/43 always |

If these numbers are not improving, the workflow documents are not being followed — not because agents are bad, but because the enforcement mechanism is missing. Fix the enforcement, not the document.
