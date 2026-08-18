# Branch Protection Checklist — DO THIS FIRST

Without these settings, every CI workflow is **decorative**. Any developer or agent can push directly to `main` and skip all checks.

**Prerequisites**: Admin access to the GitHub repository.

---

## Steps (GitHub Web UI)

### 1. Navigate
GitHub repo → **Settings** → **Branches** → **Add branch protection rule**

### 2. Branch name pattern
Type: `main`

### 3. Pull request requirements
- ✅ **Require a pull request before merging**
  - Required approvals: `1`
  - ✅ Dismiss stale pull request approvals when new commits are pushed
  - ✅ Require review from Code Owners (uses `.github/CODEOWNERS`)
- ✅ **Require conversation resolution before merging**
- ✅ **Require linear history**

### 4. Required status checks
- ✅ **Require status checks to pass before merging**
- ✅ Require branches to be up to date before merging

Check the following status checks:
- [ ] `Supabase DB Lint` (from `db-security-lint.yml`)
- [ ] `TypeScript Types Sync Check` (from `db-security-lint.yml`)
- [ ] `Gitleaks Secret Scan` (from `secrets-scan.yml`)
- [ ] `SQLFluff (Ratchet Mode)` (from `sql-ratchet.yml`)

### 5. Push restrictions
- ✅ **Do not allow bypassing the above settings**

### 6. Save changes
Click **Save changes**.
