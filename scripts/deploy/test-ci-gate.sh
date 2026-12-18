#!/usr/bin/env bash
# ============================================================================
# test-ci-gate.sh — simulation + budget-contract suite for the Vercel
# production deploy gate (PR #150 r258/r259).
#
# Part 1 — gate fixtures: every fixture under fixtures/ replays a poll-by-poll
# history of the workflow-run list for one deploy SHA; the gate runs against
# it in --simulate mode through the SAME decision code the production deploy
# uses (fixtures only replace the two fetchers). An `expect` file pins:
#
#   exit=<0|1>        required exit code
#   grep=<text>       text that MUST appear in the output (repeatable)
#   neg=<text>        text that must NOT appear (repeatable)
#   min_polls=<n>     minimum observed "poll #" lines (default 2: the gate
#                     never passes on a single poll — stabilization)
#
# Scenarios include the two negative simulations GPT asked for explicitly:
# a required workflow that registers LATE (must still block premature
# success) and one that never appears at all (must fail after grace).
#
# Part 2 (r259, GPT r258 review P2 request 3) — budget-contract scenarios:
# the CI-gate deadline and the deploy job's timeout must form an explicit
# compatible budget (scripts/deploy/deploy-budget.env), the workflow YAML
# must stay in sync with it, and the post-gate runtime assertion must fail
# closed when the build/deploy reserve is no longer covered.
#
# Exit 0 iff every scenario matches.
# ============================================================================
set -uo pipefail   # NOT -e: this runner collects and reports failures.

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GATE="$HERE/ci-gate.sh"
BUDGET="$HERE/budget-check.sh"
BUDGET_ENV="$HERE/deploy-budget.env"
DEPLOY_YML="$HERE/../../.github/workflows/vercel-deploy.yml"
FIXTURES="$HERE/fixtures"

# Compressed timing for the suite (production defaults live in ci-gate.sh):
# 1 s polls, 2 s overall deadline, 1 s registration grace, 2 settle polls.
# Fixtures may override further via their config.env.
export GATE_POLL_SECONDS=1
export GATE_DEADLINE_SECONDS=4
export GATE_GRACE_SECONDS=2
export GATE_SETTLE_POLLS=2

total=0
failed=0

for scen_dir in "$FIXTURES"/*/; do
  [ -d "$scen_dir" ] || continue
  name="$(basename "$scen_dir")"
  expect_file="$scen_dir/expect"
  if [ ! -f "$expect_file" ]; then
    echo "SKIP  $name (no expect file)"
    continue
  fi
  total=$(( total + 1 ))

  want_exit=""
  want_min_polls=2
  want_greps=()
  want_negs=()
  while IFS= read -r line; do
    case "$line" in
      exit=*)        want_exit="${line#exit=}" ;;
      min_polls=*)   want_min_polls="${line#min_polls=}" ;;
      grep=*)        want_greps+=("${line#grep=}") ;;
      neg=*)         want_negs+=("${line#neg=}") ;;
      '#'*)          : ;;
      '')            : ;;
      *)             echo "  WARN unrecognized expect line: $line" ;;
    esac
  done < "$expect_file"

  log_file="$(mktemp)"
  bash "$GATE" --simulate "$scen_dir" >"$log_file" 2>&1
  rc=$?

  problems=()
  if [ -z "$want_exit" ]; then
    problems+=("expect file missing exit=")
  elif [ "$rc" != "$want_exit" ]; then
    problems+=("exit=$rc, want exit=$want_exit")
  fi
  for g in "${want_greps[@]}"; do
    grep -qF -- "$g" "$log_file" || problems+=("output missing: $g")
  done
  for g in "${want_negs[@]}"; do
    grep -qF -- "$g" "$log_file" && problems+=("output unexpectedly contains: $g")
  done
  polls="$(grep -c 'poll #' "$log_file" || true)"
  if [ "${polls:-0}" -lt "$want_min_polls" ]; then
    problems+=("observed ${polls} poll(s), want >= $want_min_polls")
  fi

  if [ "${#problems[@]}" -eq 0 ]; then
    echo "PASS  $name"
  else
    echo "FAIL  $name"
    for p in "${problems[@]}"; do echo "      - $p"; done
    sed 's/^/        | /' "$log_file"
    failed=$(( failed + 1 ))
  fi
  rm -f "$log_file"
done

# ---------------------------------------------------------------------------
# Part 2 — budget-contract scenarios (r259; GPT r258 review P2 request 3:
# "add a test or documented arithmetic showing that the maximum gate wait
# cannot consume the build/deploy reserve").
# ---------------------------------------------------------------------------
budget_total=0
budget_failed=0

# Load the budget values for scenario construction (same file the
# workflow's gate step sources — the single source of truth).
# shellcheck disable=SC1090
. "$BUDGET_ENV"

# 14. budget-static-pass — the shipped budget file satisfies the contract.
static_log="$(mktemp)"
bash "$BUDGET" --phase static >"$static_log" 2>&1; static_rc=$?
if [ "$static_rc" -eq 0 ] && grep -qF 'BUDGET: PASS' "$static_log"; then
  echo "PASS  budget-static-pass"
  budget_total=$(( budget_total + 1 ))
else
  echo "FAIL  budget-static-pass"
  sed 's/^/        | /' "$static_log"
  budget_total=$(( budget_total + 1 )); budget_failed=$(( budget_failed + 1 ))
fi
rm -f "$static_log"

# 15. budget-static-drift-fail — a drifted budget file (job timeout shrunk
# without resizing the components) must fail closed.
drift_env="$(mktemp)"
sed "s/^JOB_TIMEOUT_SECONDS=.*/JOB_TIMEOUT_SECONDS=600/" "$BUDGET_ENV" > "$drift_env"
drift_log="$(mktemp)"
bash "$BUDGET" --phase static --budget-file "$drift_env" >"$drift_log" 2>&1; drift_rc=$?
if [ "$drift_rc" -eq 1 ] && grep -qF 'BUDGET: FAIL' "$drift_log"; then
  echo "PASS  budget-static-drift-fail"
  budget_total=$(( budget_total + 1 ))
else
  echo "FAIL  budget-static-drift-fail"
  sed 's/^/        | /' "$drift_log"
  budget_total=$(( budget_total + 1 )); budget_failed=$(( budget_failed + 1 ))
fi
rm -f "$drift_env" "$drift_log"

# 16. budget-yaml-sync — the workflow's timeout-minutes equals
# JOB_TIMEOUT_SECONDS/60, appears exactly once, and the gate step sources
# the budget file (proving gate deadline and job timeout share one source).
yaml_problems=()
yaml_hits="$(grep -cE '^[[:space:]]*timeout-minutes:[[:space:]]*[0-9]+[[:space:]]*$' "$DEPLOY_YML" || true)"
if [ "$yaml_hits" -ne 1 ]; then
  yaml_problems+=("expected exactly 1 timeout-minutes line in vercel-deploy.yml, found ${yaml_hits}")
else
  yaml_minutes="$(grep -E '^[[:space:]]*timeout-minutes:[[:space:]]*[0-9]+[[:space:]]*$' "$DEPLOY_YML" | tr -dc '0-9')"
  if [ "${yaml_minutes:-0}" -ne "$(( JOB_TIMEOUT_SECONDS / 60 ))" ]; then
    yaml_problems+=("vercel-deploy.yml timeout-minutes=${yaml_minutes} but deploy-budget.env JOB_TIMEOUT_SECONDS=${JOB_TIMEOUT_SECONDS}s ($(( JOB_TIMEOUT_SECONDS / 60 )) min) — the job timeout and the budget drifted apart")
  fi
fi
if ! grep -qF 'deploy-budget.env' "$DEPLOY_YML"; then
  yaml_problems+=("vercel-deploy.yml no longer sources deploy-budget.env in the gate step — the gate deadline would no longer share the budget's single source of truth")
fi
if ! grep -qF 'budget-check.sh --phase post-gate' "$DEPLOY_YML"; then
  yaml_problems+=("vercel-deploy.yml no longer runs the post-gate budget assertion")
fi
if [ "${#yaml_problems[@]}" -eq 0 ]; then
  echo "PASS  budget-yaml-sync"
  budget_total=$(( budget_total + 1 ))
else
  echo "FAIL  budget-yaml-sync"
  for p in "${yaml_problems[@]}"; do echo "      - $p"; done
  budget_total=$(( budget_total + 1 )); budget_failed=$(( budget_failed + 1 ))
fi

# 17. budget-post-gate-pass — after a MAXIMUM gate wait (elapsed =
# GATE_DEADLINE_SECONDS + setup allowance), the reserve must still be
# covered: remaining = 3300 - 180 - 1500 = 1620 >= 1320.
t0_file="$(mktemp)"
echo "$(( $(date +%s) - SETUP_ALLOWANCE_SECONDS - GATE_DEADLINE_SECONDS ))" > "$t0_file"
pg_log="$(mktemp)"
bash "$BUDGET" --phase post-gate --t0-file "$t0_file" >"$pg_log" 2>&1; pg_rc=$?
if [ "$pg_rc" -eq 0 ] && grep -qF 'BUDGET: PASS' "$pg_log" \
   && ! grep -qF 'BUDGET: FAIL' "$pg_log"; then
  echo "PASS  budget-post-gate-pass"
  budget_total=$(( budget_total + 1 ))
else
  echo "FAIL  budget-post-gate-pass"
  sed 's/^/        | /' "$pg_log"
  budget_total=$(( budget_total + 1 )); budget_failed=$(( budget_failed + 1 ))
fi
rm -f "$t0_file" "$pg_log"

# 18. budget-post-gate-fail — elapsed past the point where the reserve is
# no longer covered (elapsed = JOB_TIMEOUT - RESERVE + 60) must fail closed
# with the numbers named.
t0_file="$(mktemp)"
echo "$(( $(date +%s) - ( JOB_TIMEOUT_SECONDS - BUILD_RESERVE_MIN_SECONDS + 60 ) ))" > "$t0_file"
pf_log="$(mktemp)"
bash "$BUDGET" --phase post-gate --t0-file "$t0_file" >"$pf_log" 2>&1; pf_rc=$?
if [ "$pf_rc" -eq 1 ] && grep -qF 'BUDGET: FAIL' "$pf_log"; then
  echo "PASS  budget-post-gate-fail"
  budget_total=$(( budget_total + 1 ))
else
  echo "FAIL  budget-post-gate-fail"
  sed 's/^/        | /' "$pf_log"
  budget_total=$(( budget_total + 1 )); budget_failed=$(( budget_failed + 1 ))
fi
rm -f "$t0_file" "$pf_log"

echo "------------------------------------------------------------------"
echo "ci-gate simulation suite: $(( total - failed ))/${total} scenarios passed"
echo "deploy budget contract: $(( budget_total - budget_failed ))/${budget_total} checks passed"
[ "$failed" -eq 0 ] && [ "$budget_failed" -eq 0 ]
