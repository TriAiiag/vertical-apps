#!/usr/bin/env bash
# ============================================================================
# ci-gate.sh — fail-closed same-commit CI gate for the Vercel production
# deploy (PR #150, r258). Invoked by .github/workflows/vercel-deploy.yml.
#
# Defect being fixed (GPT r257 review of PR #150, finding 1 / P2):
#   The r257 gate polled the workflow runs *currently visible* for the deploy
#   SHA and succeeded once nothing visible was pending or failed. A mandatory
#   workflow whose run had not registered yet — or never (workflow disabled,
#   renamed, path-filter surprise) — was invisible to that check, so the gate
#   could declare success prematurely. It also accepted conclusion=skipped
#   for every workflow indiscriminately.
#
# Fail-closed contract implemented here:
#   1. An explicit allowlist of MANDATORY push-to-main workflows must be
#      present for the exact deploy SHA, each concluding `success`.
#      (Verified against live main pushes: a11y, behavioral-evals,
#      db-security-lint, evals, npm-audit, secrets-scan, semgrep, w1-gate —
#      all eight trigger unconditionally on push to main.)
#   2. Path-conditional workflows (CI: paths-ignore docs/markdown;
#      License Gate: paths package/dependency files) may be absent ONLY if
#      the commit's changed files prove their path filter excludes them.
#      The file list comes from the commits API; its 300-entry cap counts
#      as unprovable and therefore fails.
#   3. Missing mandatory/expected runs are tolerated only during a bounded
#      REGISTRATION GRACE period (GitHub registers push runs within seconds;
#      the default bound is 300 s). After grace, absence is a hard failure.
#   4. conclusion=skipped is accepted ONLY for push-event runs of workflows
#      outside the two allowlists (unknown path-filtered workflows). A
#      mandatory or conditional workflow that concludes `skipped` fails:
#      neither has a path filter on push, so a skip means the contract
#      changed and a human must look.
#   5. Any push-event run on the SHA that failed / was cancelled / timed out
#      fails the gate immediately (this also covers the force-push-away
#      case, where GitHub cancels the superseded commit's runs).
#   6. Success must be STABLE: the green condition has to hold on
#      GATE_SETTLE_POLLS consecutive polls before PASS is declared, so a
#      run that registers a few seconds late is still observed.
#   7. Runs with event != push (scheduled crons, manual dispatches of other
#      workflows, pull_request runs on the same SHA) are OUT OF SCOPE for
#      both waiting and gating — they are not caused by this commit. They
#      are counted and logged for transparency. (The r257 gate waited on
#      cron runs attached to the same SHA; that was over-scoping.)
#
# Maintenance rule: adding/renaming a push-to-main workflow requires
# updating MANDATORY_WORKFLOWS / CONDITIONAL_WORKFLOWS in the same PR. The
# gate fails closed on unknown *failures* but cannot wait for workflows it
# does not know about — the allowlist is the protection contract.
#
# Modes:
#   live:     ci-gate.sh --repo OWNER/REPO --sha <full-sha>
#             (requires gh + GH_TOKEN; used by vercel-deploy.yml)
#   simulate: ci-gate.sh --simulate <fixture-dir>
#             (reads fixture TSV snapshots instead of the API, so the tested
#              code path is the shipped one; used by test-ci-gate.sh)
#
# Fixture layout (simulate mode):
#   polls/001.tsv ...        one TSV per poll, columns:
#                            id, event, status, conclusion ("-"), name
#                            (last snapshot repeats if polls outlast it)
#   commit_files.txt         one changed filename per line (optional)
#   config.env               sourced; may override GATE_* and set
#                            GATE_SIM_FILES_CAPPED=1
#
# Output: every poll is logged; the final line is "CI-GATE: PASS" or
# "CI-GATE: FAIL (<reason>)". Exit 0 on pass, 1 on fail, 2 on usage errors.
# Live mode additionally emits ::error:: annotations for the Actions UI.
# ============================================================================
set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration (env-overridable; the test runner pins small values).
# ---------------------------------------------------------------------------
GATE_SELF_NAME="${GATE_SELF_NAME:-Vercel Production Deploy}"
GATE_GRACE_SECONDS="${GATE_GRACE_SECONDS:-300}"          # registration grace
GATE_DEADLINE_SECONDS="${GATE_DEADLINE_SECONDS:-1500}"   # overall wait bound
GATE_POLL_SECONDS="${GATE_POLL_SECONDS:-30}"             # poll interval
GATE_SETTLE_POLLS="${GATE_SETTLE_POLLS:-2}"              # stable-green polls

# Workflows that MUST run on every push to main (no path filters on push).
MANDATORY_WORKFLOWS=(
  "Accessibility Check"
  "Behavioral Evals (Run Code)"
  "Database Security & Types Lint"
  "Jayeon OS Evals & Quality Gates"
  "NPM Audit"
  "Secrets Scan"
  "Semgrep Security Scan"
  "W1 Gate (typecheck + sql-static + jest-full + sql-live-bind)"
)

# Workflows that are path-conditional on push to main: "name|predicate".
# Their absence is legal only when the commit's files prove the path filter
# excludes the commit (see conditional_expected_present below).
CONDITIONAL_WORKFLOWS=(
  "CI|ci_paths_ignore"
  "License Gate|license_paths"
)

# ---------------------------------------------------------------------------
# Argument parsing.
# ---------------------------------------------------------------------------
MODE="live"
REPO=""
SHA=""
SIM_DIR=""

usage() {
  cat >&2 <<'USAGE'
usage: ci-gate.sh --repo OWNER/REPO --sha <full-sha>   (live mode)
       ci-gate.sh --simulate <fixture-dir>             (simulation mode)
USAGE
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --repo)     [ $# -ge 2 ] || usage; REPO="$2"; shift 2 ;;
    --sha)      [ $# -ge 2 ] || usage; SHA="$2"; shift 2 ;;
    --simulate) [ $# -ge 2 ] || usage; MODE="sim"; SIM_DIR="$2"; shift 2 ;;
    -h|--help)  usage ;;
    *)          echo "unknown argument: $1" >&2; usage ;;
  esac
done

log() { echo "[ci-gate] $*"; }

fail() {
  if [ "$MODE" = "live" ]; then
    echo "::error::CI-GATE: FAIL ($1)"
  fi
  echo "CI-GATE: FAIL ($1)"
  exit 1
}

if [ "$MODE" = "sim" ]; then
  [ -d "$SIM_DIR" ] || { echo "fixture dir not found: $SIM_DIR" >&2; exit 2; }
  # shellcheck disable=SC1091  # fixture config is test data by design
  if [ -f "$SIM_DIR/config.env" ]; then
    . "$SIM_DIR/config.env"
  fi
  mapfile -t SIM_SNAPSHOTS < <(ls -1 "$SIM_DIR"/polls/*.tsv 2>/dev/null | sort)
  [ "${#SIM_SNAPSHOTS[@]}" -gt 0 ] || { echo "fixture has no polls/*.tsv: $SIM_DIR" >&2; exit 2; }
  log "mode=simulate fixture=$SIM_DIR snapshots=${#SIM_SNAPSHOTS[@]} grace=${GATE_GRACE_SECONDS}s deadline=${GATE_DEADLINE_SECONDS}s poll=${GATE_POLL_SECONDS}s settle=${GATE_SETTLE_POLLS}"
else
  [ -n "$REPO" ] && [ -n "$SHA" ] || usage
  command -v gh >/dev/null 2>&1 || fail "gh CLI not available"
  [ -n "${GH_TOKEN:-}" ] || fail "GH_TOKEN not set"
  log "mode=live repo=$REPO sha=$SHA grace=${GATE_GRACE_SECONDS}s deadline=${GATE_DEADLINE_SECONDS}s poll=${GATE_POLL_SECONDS}s settle=${GATE_SETTLE_POLLS}"
fi
log "mandatory (${#MANDATORY_WORKFLOWS[@]}): ${MANDATORY_WORKFLOWS[*]}"
log "conditional (${#CONDITIONAL_WORKFLOWS[@]}): ${CONDITIONAL_WORKFLOWS[*]}"

# ---------------------------------------------------------------------------
# Data fetchers — the ONLY live/sim divergence point.
# ---------------------------------------------------------------------------
POLL_NO=0
FILES_FETCHED=0
FILES_CAPPED=0
COMMIT_FILES=""

fetch_runs() {
  if [ "$MODE" = "sim" ]; then
    local idx=$(( POLL_NO - 1 ))
    [ "$idx" -lt "${#SIM_SNAPSHOTS[@]}" ] || idx=$(( ${#SIM_SNAPSHOTS[@]} - 1 ))
    RUNS_TSV="$(tr -d '\r' < "${SIM_SNAPSHOTS[$idx]}")"
    return
  fi
  local attempt out
  for attempt in 1 2 3; do
    if out="$(gh api --paginate \
        "repos/${REPO}/actions/runs?head_sha=${SHA}&per_page=100" \
        --jq '.workflow_runs[]
              | [.id, .event, .status, (.conclusion // "-"), .name] | @tsv' 2>&1)"; then
      RUNS_TSV="$out"
      return
    fi
    log "gh api runs attempt ${attempt} failed: ${out}"
    if [ "$attempt" -lt 3 ]; then
      sleep 10
    fi
  done
  fail "cannot query workflow runs for ${SHA} (GitHub API error after 3 attempts)"
}

fetch_commit_files() {
  if [ "$MODE" = "sim" ]; then
    COMMIT_FILES=""
    if [ -f "$SIM_DIR/commit_files.txt" ]; then
      COMMIT_FILES="$(tr -d '\r' < "$SIM_DIR/commit_files.txt")"
    fi
    if [ "${GATE_SIM_FILES_CAPPED:-0}" = "1" ]; then
      FILES_CAPPED=1
    fi
    return 0
  fi
  local attempt out n
  for attempt in 1 2 3; do
    if out="$(gh api "repos/${REPO}/commits/${SHA}" \
        --jq '.files[].filename' 2>&1)"; then
      COMMIT_FILES="$out"
      n="$(printf '%s\n' "$COMMIT_FILES" | grep -c . || true)"
      # The commits API caps .files at 300 entries; at the cap the list
      # cannot prove a path-filtered absence, so treat it as unprovable.
      if [ "${n:-0}" -ge 300 ]; then
        FILES_CAPPED=1
      fi
      return 0
    fi
    log "gh api commit-files attempt ${attempt} failed: ${out}"
    if [ "$attempt" -lt 3 ]; then
      sleep 10
    fi
  done
  # Unfetchable file list: keep the gate fail-closed for absent conditionals.
  FILES_CAPPED=1
  COMMIT_FILES=""
}

# ---------------------------------------------------------------------------
# Path predicates mirroring the workflows' real `paths`/`paths-ignore`
# filters (gitignore-style globs; `*` does not cross "/").
# ---------------------------------------------------------------------------
file_ignored_by_ci() {  # CI paths-ignore: docs/**, **/*.md, inventory file
  local f="$1"
  [[ "$f" == docs/* || "$f" == *.md || "$f" == ".agents/CODEBASE_INVENTORY.md" ]]
}

ci_absence_justified() {  # every changed file is in the ignore set
  local f
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    file_ignored_by_ci "$f" || return 1
  done <<< "$COMMIT_FILES"
  return 0
}

file_triggers_license_gate() {  # License Gate push `paths` filter
  local f="$1"
  case "$f" in
    package.json|package-lock.json|license-waivers.json|scripts/license-census.py)
      return 0 ;;
  esac
  if [[ "$f" =~ ^apps/[^/]+/package\.json$ ]]; then
    return 0
  fi
  if [[ "$f" =~ ^\.agents/evals/requirements[^/]*\.txt$ ]]; then
    return 0
  fi
  return 1
}

license_gate_expected() {  # any changed file matches the License Gate paths
  local f
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    file_triggers_license_gate "$f" && return 0
  done <<< "$COMMIT_FILES"
  return 1
}

conditional_expected_present() {  # $1 = predicate id; 0 => run SHOULD exist
  case "$1" in
    ci_paths_ignore) ci_absence_justified && return 1 || return 0 ;;
    license_paths)   license_gate_expected ;;
    *) echo "unknown predicate: $1" >&2; return 0 ;;  # unknown => require
  esac
}

# ---------------------------------------------------------------------------
# Main polling loop.
# ---------------------------------------------------------------------------
SETTLE=0
while :; do
  POLL_NO=$(( POLL_NO + 1 ))
  fetch_runs

  declare -A R_ID=() R_STATUS=() R_CONCL=()
  BAD=(); PENDING=(); OUT_OF_SCOPE=0; IN_SCOPE=0

  while IFS=$'\t' read -r id event status conclusion name; do
    [ -n "${id:-}" ] || continue
    if [ "$name" = "$GATE_SELF_NAME" ] || [ "$event" != "push" ]; then
      OUT_OF_SCOPE=$(( OUT_OF_SCOPE + 1 ))
      continue
    fi
    IN_SCOPE=$(( IN_SCOPE + 1 ))
    if [ -z "${R_ID[$name]:-}" ] || [ "$id" -gt "${R_ID[$name]}" ]; then
      R_ID[$name]="$id"
      R_STATUS[$name]="$status"
      R_CONCL[$name]="$conclusion"
    fi
    if [ "$status" = "completed" ] \
       && [ "$conclusion" != "success" ] && [ "$conclusion" != "skipped" ]; then
      BAD+=("${name}=${conclusion}")
    fi
    if [ "$status" != "completed" ]; then
      PENDING+=("$name")
    fi
  done <<< "$RUNS_TSV"

  MISSING=(); NOT_SUCCESS=()
  for m in "${MANDATORY_WORKFLOWS[@]}"; do
    if [ -z "${R_ID[$m]:-}" ]; then
      MISSING+=("$m")
      continue
    fi
    if [ "${R_STATUS[$m]}" = "completed" ] && [ "${R_CONCL[$m]}" != "success" ]; then
      NOT_SUCCESS+=("${m}=${R_CONCL[$m]}")
    fi
  done

  COND_UNRESOLVED=(); COND_NOT_SUCCESS=()
  for entry in "${CONDITIONAL_WORKFLOWS[@]}"; do
    cname="${entry%%|*}"; cpred="${entry##*|}"
    if [ -n "${R_ID[$cname]:-}" ]; then
      if [ "${R_STATUS[$cname]}" = "completed" ] && [ "${R_CONCL[$cname]}" != "success" ]; then
        COND_NOT_SUCCESS+=("${cname}=${R_CONCL[$cname]}")
      fi
      continue
    fi
    if [ "$FILES_FETCHED" -eq 0 ]; then
      fetch_commit_files
      FILES_FETCHED=1
    fi
    if [ "$FILES_CAPPED" -eq 1 ]; then
      COND_UNRESOLVED+=("${cname} (commit file list capped at 300 — cannot prove path-filtered absence)")
    elif conditional_expected_present "$cpred"; then
      COND_UNRESOLVED+=("${cname} (path filter matches this commit but no run registered)")
    else
      log "conditional workflow '${cname}' absent — justified by its path filter for this commit"
    fi
  done

  log "poll #${POLL_NO}: in_scope=${IN_SCOPE} pending=${#PENDING[@]} missing=${#MISSING[@]} unresolved=${#COND_UNRESOLVED[@]} out_of_scope=${OUT_OF_SCOPE}"

  if [ "$SECONDS" -ge "$GATE_DEADLINE_SECONDS" ]; then
    fail "timed out after ${GATE_DEADLINE_SECONDS}s — pending=[${PENDING[*]:-none}] missing=[${MISSING[*]:-none}] unresolved=[${COND_UNRESOLVED[*]:-none}]"
  fi
  if [ "${#BAD[@]}" -gt 0 ]; then
    fail "failed or cancelled push run(s) on ${SHA}: ${BAD[*]}"
  fi
  if [ "${#NOT_SUCCESS[@]}" -gt 0 ]; then
    fail "mandatory workflow not success (must conclude 'success'): ${NOT_SUCCESS[*]}"
  fi
  if [ "${#COND_NOT_SUCCESS[@]}" -gt 0 ]; then
    fail "conditional workflow not success: ${COND_NOT_SUCCESS[*]}"
  fi

  if [ "${#PENDING[@]}" -eq 0 ] && [ "${#MISSING[@]}" -eq 0 ] && [ "${#COND_UNRESOLVED[@]}" -eq 0 ]; then
    SETTLE=$(( SETTLE + 1 ))
    if [ "$SETTLE" -ge "$GATE_SETTLE_POLLS" ]; then
      log "stable green on ${SETTLE} consecutive poll(s); in-scope runs:"
      for k in "${!R_ID[@]}"; do
        log "  ${R_STATUS[$k]}/${R_CONCL[$k]}  ${k}"
      done
      echo "CI-GATE: PASS"
      exit 0
    fi
    log "all required runs green — stabilization poll ${SETTLE}/${GATE_SETTLE_POLLS}"
  else
    SETTLE=0
    if [ "${#MISSING[@]}" -gt 0 ] || [ "${#COND_UNRESOLVED[@]}" -gt 0 ]; then
      if [ "$SECONDS" -ge "$GATE_GRACE_SECONDS" ]; then
        fail "required run(s) never registered for ${SHA} within ${GATE_GRACE_SECONDS}s grace — missing=[${MISSING[*]:-none}] unresolved=[${COND_UNRESOLVED[*]:-none}] — check for disabled/renamed workflows and update the allowlist in scripts/deploy/ci-gate.sh"
      fi
      log "waiting: registration grace remaining $(( GATE_GRACE_SECONDS - SECONDS ))s — missing=[${MISSING[*]:-none}] unresolved=[${COND_UNRESOLVED[*]:-none}]"
    else
      log "waiting: pending=[${PENDING[*]:-none}]"
    fi
  fi

  sleep "$GATE_POLL_SECONDS"
done
