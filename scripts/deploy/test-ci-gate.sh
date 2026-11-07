#!/usr/bin/env bash
# ============================================================================
# test-ci-gate.sh — simulation suite for scripts/deploy/ci-gate.sh
# (PR #150 r258; closes the GPT r257 P2 "required-workflow presence race"
# finding with executable evidence).
#
# Every fixture under fixtures/ replays a poll-by-poll history of the
# workflow-run list for one deploy SHA; the gate runs against it in
# --simulate mode through the SAME decision code the production deploy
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
# Exit 0 iff every scenario matches.
# ============================================================================
set -uo pipefail   # NOT -e: this runner collects and reports failures.

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GATE="$HERE/ci-gate.sh"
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

echo "------------------------------------------------------------------"
echo "ci-gate simulation suite: $(( total - failed ))/${total} scenarios passed"
[ "$failed" -eq 0 ]
