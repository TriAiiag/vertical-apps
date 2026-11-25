#!/usr/bin/env bash
# =============================================================================
# ci_trufflehog_scan.sh — shared TruffleHog scan wrapper (T3 CI-security WO)
#
# Authority chain (issue #103):
#   S1–S6 REVISE  #103/7130468614  -> revised proposal #103/7132892874
#   ACCEPT + R1–R4 #103/7149307783 -> dispatch #103/7149792972
#   Owner authorization: post-merge security & release-readiness review
#   (2026-11-25) — "P0 Implement and verify the TruffleHog scanner repair".
#
# What this fixes (vs the pre-WO ci.yml job):
#   - base passed as a FULL 40-char SHA (--since-commit <sha>) so TruffleHog's
#     resolveHash/plumbing.IsHash path is used — immune to the internal
#     re-clone ref-resolution failure that made --since-commit origin/main
#     scan 0 chunks and exit 0 on PR lanes (hosted evidence: job 138298213360)
#   - head pinned with --branch <sha> (same hash-resolution path)
#   - image pinned tag+digest (S5): 3.100.1@sha256:9c7a8325...
#   - native error gate: --fail-on-scan-errors (scan errors exit 1, never a
#     silent green) + --fail (findings exit 183) + --no-update (no egress)
#     + non-hidden --results=verified (production policy)
#   - event-SHA matrix (rev2 §3): push uses github.event.before; the 40×0
#     initial-push routes to FULL_HISTORY; pull_request uses base.sha with
#     ancestry/divergence guards (R4); the silent HEAD^ fallback is gone
#   - R1: FULL_HISTORY vacuity guard counts plain "$HEAD_SHA" — NEVER
#     "${BASE_SHA}..$HEAD_SHA" (empty base evaluates to HEAD..HEAD = 0
#     commits and would misroute every initial push to EMPTY-RANGE)
#   - S2: per-commit `git log --numstat` vacuity guard (endpoint
#     `git diff --numstat` is blind to add-then-delete); binary '-' counts 0
#   - R4: fail-closed MISSING-SCAN-SUMMARY when exit 0 lacks an integer
#     "chunks" in the `finished scanning` summary; VACUOUS-SCAN when
#     chunks==0 despite text_delta>0; :ro mounts; --no-verification only on
#     control runs
#
# Exit codes:
#   0   CLEAN (chunks > 0, no findings) | NO-TEXT-DELTA receipt | EMPTY-RANGE
#   183 FINDINGS (scanner exit preserved untranslated)
#   1   every guard failure (BEFORE-MISSING, BASE-UNRESOLABLE,
#       BASE-NON-ANCESTOR, HEAD-DIVERGENCE, ...), SCAN-ERROR,
#       MISSING-SCAN-SUMMARY, VACUOUS-SCAN, ERROR-GATE-MISMATCH, ARG errors
#
# Production caller: .github/workflows/ci.yml job "Secret Scan (TruffleHog)"
# Control caller:    .github/workflows/secret-scan-controls.yml (same file,
#                    against $RUNNER_TEMP fixtures with a custom detector)
#
# This file is sourceable: guard and post-processing functions are unit
# tested by tests/secret-scan/test_wrapper_units.sh (zero docker).
# =============================================================================

TH_IMAGE='trufflesecurity/trufflehog:3.100.1@sha256:9c7a8325d43a4af2960d3f21d61a08981d8a1bf0542e007efa2e47097e386452'
TH_RESULTS_PROD='verified'
TH_RESULTS_ALL='verified,unverified,unknown,filtered_unverified'

th_log() { printf 'TH-GATE %s\n' "$*"; }

th_fail() { # th_fail <REASON> [detail...]
  th_log "result=FAIL reason=$1" "${@:2}"
  exit 1
}

th_is_zero_sha() { [[ "$1" =~ ^0{40}$ ]]; }

th_sha40() { [[ "$1" =~ ^[0-9a-f]{40}$ ]]; }

th_resolve() { # th_resolve <repo> <sha> — commit exists?
  git -C "$1" cat-file -e "${2}^{commit}" 2>/dev/null
}

th_is_ancestor() { # th_is_ancestor <repo> <ancestor> <descendant>
  git -C "$1" merge-base --is-ancestor "$2" "$3" 2>/dev/null
}

th_range_commits() { # th_range_commits <repo> <revspec...>
  local repo=$1; shift
  git -C "$repo" rev-list --count "$@"
}

# S2 guard: per-commit numstat over the range; counts commits whose
# (additions + deletions) > 0 in TEXT files. Binary entries ('-') count 0.
# This is the form that sees add-then-delete history (endpoint diff cannot).
th_text_delta() { # th_text_delta <repo> <revspec...>
  local repo=$1; shift
  git -C "$repo" log --numstat --format="" "$@" \
    | awk -F'\t' '($1+0)+($2+0)>0 {c++} END {print c+0}'
}

# R4 fail-closed summary parsing: last '"chunks": N' in the transcript must
# yield a non-negative integer, else rc 1 (MISSING-SCAN-SUMMARY upstream).
th_parse_chunks() { # th_parse_chunks <transcript-file>
  local m
  m=$(grep -oE '"chunks": *[0-9]+' "$1" 2>/dev/null | tail -1 | grep -oE '[0-9]+$')
  [[ "$m" =~ ^[0-9]+$ ]] || return 1
  printf '%s' "$m"
}

th_parse_bytes() { # th_parse_bytes <transcript-file>
  local m
  m=$(grep -oE '"bytes": *[0-9]+' "$1" 2>/dev/null | tail -1 | grep -oE '[0-9]+$')
  [[ "$m" =~ ^[0-9]+$ ]] || return 1
  printf '%s' "$m"
}

# Post-processing of a completed scanner run. Unit-tested offline.
# th_postprocess <th_exit> <transcript-file> <text_delta> <ctx>
th_postprocess() {
  local th_exit=$1 transcript=$2 text_delta=$3 ctx=$4
  local chunks bytes

  if (( th_exit == 183 )); then
    chunks=$(th_parse_chunks "$transcript" || printf '?')
    th_log "result=FINDINGS exit=183 chunks=${chunks} ${ctx}"
    cat "$transcript"
    exit 183
  fi
  if (( th_exit != 0 )); then
    th_log "result=FAIL reason=SCAN-ERROR scanner-exit=${th_exit} ${ctx}"
    cat "$transcript"
    exit 1
  fi

  # th_exit == 0 — R4: fail closed unless an integer chunks summary exists.
  chunks=$(th_parse_chunks "$transcript") || {
    th_log "result=FAIL reason=MISSING-SCAN-SUMMARY ${ctx}"
    cat "$transcript"
    exit 1
  }
  bytes=$(th_parse_bytes "$transcript" || printf '?')

  # S1 defense-in-depth: native --fail-on-scan-errors should have converted
  # logged scan errors into exit 1; an exit-0 transcript that still shows
  # errors is a gate mismatch — fail closed, never green.
  if grep -q 'encountered errors during scan' "$transcript"; then
    th_log "result=FAIL reason=ERROR-GATE-MISMATCH ${ctx}"
    cat "$transcript"
    exit 1
  fi

  if (( chunks == 0 )); then
    th_log "result=FAIL reason=VACUOUS-SCAN chunks=0 text_delta=${text_delta} ${ctx}"
    cat "$transcript"
    exit 1
  fi

  th_log "result=CLEAN exit=0 chunks=${chunks} bytes=${bytes} text_delta=${text_delta} ${ctx}"
  exit 0
}

th_main() {
  local WS='' EVENT='' HEAD_SHA='' BEFORE='' BASE='' PR_HEAD='' CFG=''
  local RESULTS_MODE='' NO_VERIFY=0

  while (( $# )); do
    case "$1" in
      --workspace)       WS=$2; shift 2 ;;
      --event)           EVENT=$2; shift 2 ;;
      --head)            HEAD_SHA=$2; shift 2 ;;
      --before)          BEFORE=$2; shift 2 ;;
      --base)            BASE=$2; shift 2 ;;
      --pr-head)         PR_HEAD=$2; shift 2 ;;
      --config)          CFG=$2; shift 2 ;;
      --results-mode)    RESULTS_MODE=$2; shift 2 ;;
      --no-verification) NO_VERIFY=1; shift ;;
      *) th_fail ARG-ERROR "unknown-arg=$1" ;;
    esac
  done

  [[ -n "$WS" && -d "$WS" ]] || th_fail ARG-ERROR "workspace-missing-or-not-a-dir"
  [[ "$WS" = /* ]] || th_fail ARG-ERROR "workspace-must-be-absolute"
  th_sha40 "$HEAD_SHA" || th_fail ARG-ERROR "head-not-40-hex sha=$HEAD_SHA"
  [[ -z "$CFG" || ( -f "$CFG" && "$CFG" = /* ) ]] || th_fail ARG-ERROR "config-must-be-existing-absolute-file"
  [[ -z "$RESULTS_MODE" ]] && RESULTS_MODE="$TH_RESULTS_PROD"

  # ---- event-SHA matrix (rev2 §3) -----------------------------------------
  local MODE BASE_SHA=''
  case "$EVENT" in
    push)
      [[ -n "$BEFORE" ]] || th_fail BEFORE-MISSING \
        "event=push requires --before (github.event.before); refusing to guess"
      if th_is_zero_sha "$BEFORE"; then
        MODE=FULL_HISTORY      # initial push: scan the whole branch history
      else
        MODE=RANGED; BASE_SHA="$BEFORE"
      fi
      ;;
    pull_request)
      [[ -n "$BASE" ]] || th_fail BASE-MISSING "event=pull_request requires --base"
      [[ -n "$PR_HEAD" ]] || th_fail PR-HEAD-MISSING "event=pull_request requires --pr-head"
      MODE=RANGED; BASE_SHA="$BASE"
      ;;
    *) th_fail EVENT-UNSUPPORTED "event=$EVENT" ;;
  esac

  th_resolve "$WS" "$HEAD_SHA" || th_fail HEAD-UNRESOLABLE "head=$HEAD_SHA"

  local RANGE_COMMITS TEXT_DELTA SCAN_RANGE SINCE_SPEC
  if [[ "$MODE" == RANGED ]]; then
    th_sha40 "$BASE_SHA" || th_fail BASE-UNRESOLABLE "base=$BASE_SHA not-40-hex"
    th_resolve "$WS" "$BASE_SHA" || th_fail BASE-UNRESOLABLE "base=$BASE_SHA"
    th_is_ancestor "$WS" "$BASE_SHA" "$HEAD_SHA" || \
      th_fail BASE-NON-ANCESTOR "base=$BASE_SHA head=$HEAD_SHA"
    if [[ "$EVENT" == pull_request ]]; then
      # R4: PR-lane geometry guards — ancestry, never HEAD == PR_HEAD
      # (equality would fail every PR: the checkout is the merge ref).
      th_sha40 "$PR_HEAD" || th_fail HEAD-DIVERGENCE "pr-head=$PR_HEAD not-40-hex"
      th_resolve "$WS" "$PR_HEAD" || th_fail HEAD-DIVERGENCE "pr-head=$PR_HEAD"
      th_is_ancestor "$WS" "$PR_HEAD" "$HEAD_SHA" || \
        th_fail HEAD-DIVERGENCE "pr-head=$PR_HEAD not-ancestor-of head=$HEAD_SHA"
      local nparents p2
      nparents=$(git -C "$WS" rev-list --parents -n1 "$HEAD_SHA" | wc -w)
      if (( nparents == 3 )); then   # 2-parent merge commit
        p2=$(git -C "$WS" rev-parse "${HEAD_SHA}^2")
        [[ "$p2" == "$PR_HEAD" ]] || \
          th_fail HEAD-DIVERGENCE "head^2=$p2 != pr-head=$PR_HEAD"
      fi
    fi
    RANGE_COMMITS=$(th_range_commits "$WS" "${BASE_SHA}..${HEAD_SHA}")
    if (( RANGE_COMMITS == 0 )); then
      th_log "result=EMPTY-RANGE base=$BASE_SHA head=$HEAD_SHA range_commits=0 scan=skipped"
      exit 0
    fi
    TEXT_DELTA=$(th_text_delta "$WS" "${BASE_SHA}..${HEAD_SHA}")
    SCAN_RANGE="range=${BASE_SHA}..${HEAD_SHA}"
    SINCE_SPEC=(--since-commit "$BASE_SHA")
  else
    # R1 (mandatory pin): FULL_HISTORY must count plain "$HEAD_SHA".
    # "${BASE_SHA}..$HEAD_SHA" with an empty base evaluates to HEAD..HEAD
    # (0 commits) and would misroute initial pushes to EMPTY-RANGE.
    RANGE_COMMITS=$(th_range_commits "$WS" "$HEAD_SHA")
    TEXT_DELTA=$(th_text_delta "$WS" "$HEAD_SHA")
    SCAN_RANGE="range=full-history..${HEAD_SHA}"
    SINCE_SPEC=()
  fi

  th_log "gate event=$EVENT mode=$MODE base=${BASE_SHA:-none} head=$HEAD_SHA range_commits=$RANGE_COMMITS text_delta=$TEXT_DELTA image-pinned=yes"

  if (( TEXT_DELTA == 0 )); then
    th_log "result=NO-TEXT-DELTA ${SCAN_RANGE} range_commits=$RANGE_COMMITS text_delta=0 scan=skipped receipt=binary-or-empty-only"
    exit 0
  fi

  # ---- scanner invocation (E1/E2/E3/S5) -----------------------------------
  local -a docker_args=(run --rm -v "${WS}:/repo:ro")
  [[ -n "$CFG" ]] && docker_args+=(-v "${CFG}:/config.yml:ro")
  docker_args+=(
    "$TH_IMAGE"
    git file:///repo
    --branch "$HEAD_SHA"
    "${SINCE_SPEC[@]}"
    --no-update
    --fail
    --fail-on-scan-errors
  )
  [[ -n "$CFG" ]] && docker_args+=(--config /config.yml)
  (( NO_VERIFY )) && docker_args+=(--no-verification)
  docker_args+=(--results "$RESULTS_MODE")

  local transcript
  transcript=$(mktemp)
  docker "${docker_args[@]}" >"$transcript" 2>&1
  local th_exit=$?

  th_postprocess "$th_exit" "$transcript" "$TEXT_DELTA" \
    "event=$EVENT mode=$MODE ${SCAN_RANGE} range_commits=$RANGE_COMMITS"
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  th_main "$@"
fi
