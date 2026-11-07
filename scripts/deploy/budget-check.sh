#!/usr/bin/env bash
# ============================================================================
# budget-check.sh — deploy time-budget contract for the Vercel production
# deploy job (PR #150 r259; GPT r258 review, residual P2: "the job can time
# out after CI succeeds but before deployment finishes").
#
# The budget's single source of truth is scripts/deploy/deploy-budget.env:
#
#   JOB_TIMEOUT_SECONDS        must equal the deploy job's timeout-minutes x 60
#   SETUP_ALLOWANCE_SECONDS    checkout + setup-node + preflight, before the gate
#   GATE_DEADLINE_SECONDS      maximum ci-gate.sh wait (the gate enforces this
#                              bound itself; the workflow passes it in from
#                              the same file)
#   BUILD_RESERVE_MIN_SECONDS  minimum time that must remain for: Vercel CLI
#                              install + monorepo deps + `vercel pull` +
#                              `vercel build --prod` + `vercel deploy
#                              --prebuilt` when the gate passes
#   SAFETY_MARGIN_SECONDS     unallocated slack; also covers runner steps
#                              that execute before the recorded clock origin
#
#   Contract (asserted exactly):
#     SETUP + GATE + RESERVE + SAFETY == JOB_TIMEOUT
#   Consequence: after the maximum gate wait, at least RESERVE + SAFETY
#   seconds of job budget remain — the maximum gate wait can never consume
#   the build/deploy reserve.
#
# Phases:
#   --phase static
#       Assert the contract arithmetically: every value a positive integer,
#       sum exact. Run by the deploy workflow's preflight and by
#       test-ci-gate.sh's budget scenarios on every PR.
#   --phase post-gate --t0-file <file>
#       Runtime assertion used immediately after the CI gate passes:
#       computes the time the job has already spent (relative to a clock
#       origin the preflight recorded in $RUNNER_TEMP/deploy-t0) and refuses
#       to continue when the remaining job budget is below
#       BUILD_RESERVE_MIN_SECONDS. This converts a would-be mid-build job
#       timeout into an explicit, named failure before any build work is
#       started.
#
# Exit codes: 0 budget holds, 1 budget violated, 2 usage error.
# Output: final line is "BUDGET: PASS ..." or "BUDGET: FAIL (...)".
# ============================================================================
set -euo pipefail

PHASE=""
T0_FILE=""
BUDGET_FILE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/deploy-budget.env"

usage() {
  cat >&2 <<'USAGE'
usage: budget-check.sh --phase static [--budget-file <env-file>]
       budget-check.sh --phase post-gate --t0-file <file> [--budget-file <env-file>]
USAGE
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --phase)       [ $# -ge 2 ] || usage; PHASE="$2"; shift 2 ;;
    --t0-file)     [ $# -ge 2 ] || usage; T0_FILE="$2"; shift 2 ;;
    --budget-file) [ $# -ge 2 ] || usage; BUDGET_FILE="$2"; shift 2 ;;
    -h|--help)     usage ;;
    *)             echo "unknown argument: $1" >&2; usage ;;
  esac
done

case "$PHASE" in
  static|post-gate) : ;;
  "")               usage ;;
  *)                echo "unknown phase: $PHASE" >&2; usage ;;
esac
if [ "$PHASE" = "post-gate" ] && [ -z "$T0_FILE" ]; then
  echo "--phase post-gate requires --t0-file" >&2
  usage
fi

[ -f "$BUDGET_FILE" ] || { echo "budget file not found: $BUDGET_FILE" >&2; exit 2; }
# shellcheck disable=SC1090  # the budget file is the reviewed single source
. "$BUDGET_FILE"

err() {
  if [ "${GITHUB_ACTIONS:-false}" = "true" ]; then
    echo "::error::BUDGET: FAIL ($1)"
  fi
  echo "BUDGET: FAIL ($1)"
  exit 1
}

for v in JOB_TIMEOUT_SECONDS SETUP_ALLOWANCE_SECONDS GATE_DEADLINE_SECONDS \
         BUILD_RESERVE_MIN_SECONDS SAFETY_MARGIN_SECONDS; do
  val="${!v:-}"
  if ! [[ "$val" =~ ^[0-9]+$ ]] || [ "$val" -le 0 ]; then
    err "${v}=${val:-<unset>} is not a positive integer (budget file: ${BUDGET_FILE})"
  fi
done

CONTRACT_SUM=$(( SETUP_ALLOWANCE_SECONDS + GATE_DEADLINE_SECONDS \
                 + BUILD_RESERVE_MIN_SECONDS + SAFETY_MARGIN_SECONDS ))
echo "[budget] file=${BUDGET_FILE}"
echo "[budget] job_timeout=${JOB_TIMEOUT_SECONDS}s setup_allowance=${SETUP_ALLOWANCE_SECONDS}s gate_deadline=${GATE_DEADLINE_SECONDS}s build_reserve_min=${BUILD_RESERVE_MIN_SECONDS}s safety_margin=${SAFETY_MARGIN_SECONDS}s"

if [ "$CONTRACT_SUM" -ne "$JOB_TIMEOUT_SECONDS" ]; then
  err "contract broken: setup(${SETUP_ALLOWANCE_SECONDS}) + gate(${GATE_DEADLINE_SECONDS}) + reserve(${BUILD_RESERVE_MIN_SECONDS}) + safety(${SAFETY_MARGIN_SECONDS}) = ${CONTRACT_SUM}s != job timeout ${JOB_TIMEOUT_SECONDS}s — resize the budget in ${BUDGET_FILE} (and the job's timeout-minutes, which must equal JOB_TIMEOUT_SECONDS/60)"
fi

if [ "$PHASE" = "static" ]; then
  echo "BUDGET: PASS (contract exact: ${SETUP_ALLOWANCE_SECONDS} + ${GATE_DEADLINE_SECONDS} + ${BUILD_RESERVE_MIN_SECONDS} + ${SAFETY_MARGIN_SECONDS} = ${JOB_TIMEOUT_SECONDS}s = $(( JOB_TIMEOUT_SECONDS / 60 )) min job timeout; after a maximum gate wait, >= ${BUILD_RESERVE_MIN_SECONDS}s build/deploy reserve remains)"
  exit 0
fi

# --- post-gate phase -------------------------------------------------------
[ -f "$T0_FILE" ] || err "clock-origin file not found: ${T0_FILE} (the deploy preflight must write it)"
T0="$(tr -d '[:space:]' < "$T0_FILE")"
[[ "$T0" =~ ^[0-9]+$ ]] || err "clock-origin file ${T0_FILE} does not contain a unix timestamp"

NOW="$(date +%s)"
ELAPSED=$(( NOW - T0 ))
if [ "$ELAPSED" -lt 0 ]; then
  # Small negative skew between step clocks is tolerable; anything larger
  # means the origin file is wrong, which we treat as a broken assertion.
  if [ "$ELAPSED" -lt -60 ]; then
    err "clock origin is ${ELAPSED}s in the future — ${T0_FILE} is inconsistent"
  fi
  ELAPSED=0
fi

REMAINING=$(( JOB_TIMEOUT_SECONDS - ELAPSED ))
echo "[budget] elapsed=${ELAPSED}s remaining=${REMAINING}s (job timeout ${JOB_TIMEOUT_SECONDS}s)"

if [ "$REMAINING" -lt "$BUILD_RESERVE_MIN_SECONDS" ]; then
  err "only ${REMAINING}s of job budget remain, below the ${BUILD_RESERVE_MIN_SECONDS}s build/deploy reserve (elapsed ${ELAPSED}s of the ${JOB_TIMEOUT_SECONDS}s job) — refusing to start the build; the CI gate consumed too much of the job budget"
fi

echo "BUDGET: PASS (${REMAINING}s of job budget remain >= ${BUILD_RESERVE_MIN_SECONDS}s build/deploy reserve after ${ELAPSED}s elapsed — the gate did not consume the reserve)"
