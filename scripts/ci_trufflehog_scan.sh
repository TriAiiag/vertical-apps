#!/usr/bin/env bash
# =============================================================================
# ci_trufflehog_scan.sh — shared TruffleHog scan wrapper (T3 CI-security WO)
#
# Authority chain (issue #103):
#   S1–S6 REVISE  #103/7130468614  -> revised proposal #103/7132892874
#   ACCEPT + R1–R4 #103/7149307783 -> dispatch #103/7149792972
#   OD1 ratified   #103/7180070973 -> Antigravity REVISE #192/7179053955
#   OD1 Chair adjudication ACCEPT-IMPLEMENT #103/7183229601 (D1 + revised
#   D2/D3 mandatory pins) — delivered at 06716a88..16c344e1.
#   OD1-FINAL Owner+Chair correction #103/7187047817 / #192/7187053814
#   pins (a)–(d) — THIS revision implements them.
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
# OD1 D1 (checked probes — #103/7183229601, falsifiers F2/F3):
#   - EVERY Git probe is exit-code checked and its integer output validated
#     (^[0-9]+$) BEFORE arithmetic: rev-list counts (COUNT-FAILURE), the
#     numstat text delta (NUMSTAT-PROBE-FAILURE), merge geometry/second
#     parent (GEOMETRY-PROBE-FAILURE), and the merge-patch extraction
#     (MERGE-PATCH-PROBE-FAILURE). A failed probe exits 1 with a named
#     reason — never an empty string coerced to 0 (the old EMPTY-RANGE /
#     NO-TEXT-DELTA green-lies).
#   - th_parse_chunks/th_parse_bytes are anchored to the ACTUAL single
#     `finished scanning` summary line: zero such lines (missing), a summary
#     without a valid uint (malformed), or more than one (ambiguous) all
#     fail closed.
#   - All temp artifacts live under one TH_TMPDIR removed by an EXIT/INT/TERM
#     trap on every path, failure included.
#
# OD1 D2 (merge-content coverage — Antigravity #192/7179053955):
#   trufflehog@v3.100.1's git source runs `git log --full-history --patch`
#   WITHOUT -m/-c/--cc, so it NEVER reads merge-commit diffs while still
#   emitting one metadata chunk per commit — an evil merge (or conflict
#   resolution) carrying a secret exits 0 CLEAN. Fix: extract the actual
#   combined merge diffs with checked `git log --merges --cc --patch
#   --format=""` (RANGED "${BASE_SHA}..${HEAD_SHA}", FULL_HISTORY
#   "$HEAD_SHA" — never an endpoint diff, which is blind to
#   merge-then-delete); when the extracted patch has real text hunks, scan
#   it via `trufflehog filesystem` inside the SAME pinned container with the
#   SAME --no-update --fail --fail-on-scan-errors / config / verification /
#   results policy, mounted :ro. NO-TEXT-DELTA is gated only after BOTH the
#     checked ordinary delta and the merge-hunk extraction are empty; the
#   ordinary history scan still runs whenever text_delta>0; required scan
#   results are AGGREGATED — no intermediate CLEAN/exit 0 before every
#   required scan has passed (findings 183, probe/scan errors 1, every
#   executed clean required scan must show valid positive chunks).
#
# OD1-FINAL telemetry contract (#103/7187047817 (a)/(b) — closes Antigravity
# nits N1/N2 of #192/7185223807):
#   - `result=CLEAN` is reserved SOLELY for the single final aggregate line
#     emitted by th_aggregate AFTER every required sub-scan passed. A mixed
#     run (history PASS + merge-patch FINDINGS) contains the token CLEAN
#     NOWHERE in its output while still exiting 183.
#   - Sub-scan outcomes use the `subscan_result=` namespace
#     (PASS | FINDINGS | FAIL) and NEVER carry a bare `exit=` field; exit
#     codes live on process-level lines only (`result=… aggregate exit=N`).
#     This removes the intermediate `result=CLEAN exit=0 … scan=history`
#     ambiguity a naive log scraper could trip on.
#   - Skipped sub-scans report the explicit status `skipped` in the
#     aggregate line (`history_scan_rc=skipped` / `merge_scan_rc=skipped`),
#     never a synthetic 0.
#
# Exit codes (unchanged by the telemetry revision):
#   0   CLEAN (all required scans chunks > 0, no findings)
#       | NO-TEXT-DELTA receipt | EMPTY-RANGE
#   183 FINDINGS (scanner exit preserved untranslated)
#   1   every guard failure (BEFORE-MISSING, BASE-UNRESOLABLE,
#       BASE-NON-ANCESTOR, HEAD-DIVERGENCE, COUNT-FAILURE,
#       NUMSTAT-PROBE-FAILURE, MERGE-PATCH-PROBE-FAILURE,
#       MERGE-HUNK-COUNT-FAILURE, GEOMETRY-PROBE-FAILURE, ...), SCAN-ERROR,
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

# D1: reject empty/non-decimal/invalid integers BEFORE any arithmetic.
th_uint_valid() { [[ "$1" =~ ^[0-9]+$ ]]; }

th_resolve() { # th_resolve <repo> <sha> — commit exists?
  git -C "$1" cat-file -e "${2}^{commit}" 2>/dev/null
}

th_is_ancestor() { # th_is_ancestor <repo> <ancestor> <descendant>
  git -C "$1" merge-base --is-ancestor "$2" "$3" 2>/dev/null
}

# D1-checked rev-list --count: git failure or non-uint output => rc 1
# (the pre-OD1 form captured an empty string and (( == 0 )) coerced it into
# the EMPTY-RANGE green-lie — falsifier F2).
th_range_commits() { # th_range_commits <repo> <revspec...>
  local repo=$1; shift
  local out
  out=$(git -C "$repo" rev-list --count "$@" 2>/dev/null) || return 1
  th_uint_valid "$out" || return 1
  printf '%s' "$out"
}

# S2 guard (D1-checked): per-commit numstat over the range; counts commits
# whose (additions + deletions) > 0 in TEXT files. Binary entries ('-')
# count 0. git runs into a temp file (no pipe), its exit code is checked,
# and the awk count must be a uint — a failing `git log` producer can no
# longer masquerade as text_delta=0 through awk's exit 0 (falsifier F3).
# This is the form that sees add-then-delete history (endpoint diff cannot).
th_text_delta() { # th_text_delta <repo> <revspec...>
  local repo=$1; shift
  local tmp out
  tmp=$(mktemp) || return 1
  if ! git -C "$repo" log --numstat --format="" "$@" >"$tmp" 2>/dev/null; then
    rm -f "$tmp"; return 1
  fi
  out=$(awk -F'\t' '($1+0)+($2+0)>0 {c++} END {print c+0}' "$tmp")
  local rc=$?
  rm -f "$tmp"
  (( rc == 0 )) || return 1
  th_uint_valid "$out" || return 1
  printf '%s' "$out"
}

# OD1 D2: extract the ACTUAL combined merge diffs. `--cc --patch` emits real
# hunks for evil merges / conflict resolutions and NOTHING for clean merges
# (Antigravity A-Exec, #192/7179053955 §2.2; `--cc --numstat` was falsified —
# it falls back to first-parent diff and fires on clean merges). Any git
# failure returns 1 (MERGE-PATCH-PROBE-FAILURE upstream).
th_extract_merge_patch() { # th_extract_merge_patch <repo> <outfile> <revspec...>
  local repo=$1 out=$2; shift 2
  if ! git -C "$repo" log --merges --cc --patch --format="" "$@" >"$out" 2>/dev/null; then
    return 1
  fi
  return 0
}

# OD1 D2: count actual text-hunk lines in a COMBINED (--cc) merge patch.
# Combined-diff content lines carry a TWO-character parent column prefix
# ('++' added vs both parents, ' +', '+ ', '- '... ); '  ' is context.
# File headers ('diff --cc', 'index', '--- a/', '+++ b/') never appear inside
# hunk bodies, so counting is gated on having seen a '@@' hunk header.
# Clean merges yield a completely empty patch (0 hunks).
th_merge_hunk_count() { # th_merge_hunk_count <patchfile>
  local out
  out=$(awk '
    /^diff / { inhunk = 0; next }
    /^@@/    { inhunk = 1; next }
    inhunk && /^[-+ ][-+ ]/ && ! /^  / { c++ }
    END { print c + 0 }
  ' "$1") || return 1
  th_uint_valid "$out" || return 1
  printf '%s' "$out"
}

# D1 parser state for named failure detail. Computed WITHOUT command
# substitution in th_postprocess (a $(...) subshell would not propagate the
# global back), so this is a pure function of the transcript.
th_summary_state() { # th_summary_state <transcript-file> -> missing|ambiguous|malformed|ok
  local f=$1 nsumm m
  nsumm=$(grep -cF 'finished scanning' "$f" 2>/dev/null)
  th_uint_valid "$nsumm" || { printf 'missing'; return; }
  (( nsumm == 0 )) && { printf 'missing'; return; }
  (( nsumm > 1 )) && { printf 'ambiguous'; return; }
  m=$(grep -F 'finished scanning' "$f" | grep -oE '"chunks": *[0-9]+')
  if [[ -z "$m" ]]; then printf 'malformed'; return; fi
  m=${m##*:}
  m=${m//[[:space:]]/}
  th_uint_valid "$m" || { printf 'malformed'; return; }
  printf 'ok'
}

# R4/D1 fail-closed summary parsing, ANCHORED to the actual
# `finished scanning` summary line. Rejects:
#   - zero `finished scanning` lines            (missing)
#   - a summary without a valid uint chunks key (malformed)
#   - more than one `finished scanning` line    (ambiguous)
# chunks appearing on any other line are ignored (the pre-OD1 parser's
# last-wins scan of the whole transcript is withdrawn).
th_parse_chunks() { # th_parse_chunks <transcript-file>
  local f=$1 m
  m=$(grep -F 'finished scanning' "$f" 2>/dev/null | grep -oE '"chunks": *[0-9]+' | head -1)
  [[ -n "$m" ]] || return 1
  local nsumm
  nsumm=$(grep -cF 'finished scanning' "$f" 2>/dev/null)
  th_uint_valid "$nsumm" && (( nsumm == 1 )) || return 1
  m=${m##*:}
  m=${m//[[:space:]]/}
  th_uint_valid "$m" || return 1
  printf '%s' "$m"
}

# Same anchor for the bytes field (informational; caller tolerates '?').
th_parse_bytes() { # th_parse_bytes <transcript-file>
  local f=$1 m
  grep -cF 'finished scanning' "$f" 2>/dev/null | grep -qx '1' || return 1
  m=$(grep -F 'finished scanning' "$f" | grep -oE '"bytes": *[0-9]+')
  [[ -n "$m" ]] || return 1
  m=${m##*:}
  m=${m//[[:space:]]/}
  th_uint_valid "$m" || return 1
  printf '%s' "$m"
}

# Trap target for th_main temp cleanup (all failure paths included). Safe
# no-op when TH_TMPDIR is unset (sourced unit-test use).
th_cleanup() {
  if [[ -n "${TH_TMPDIR:-}" && -d "${TH_TMPDIR:-}" ]]; then
    rm -rf "$TH_TMPDIR"
  fi
  return 0
}

# Post-processing of ONE completed sub-scan (history or merge-patch).
# Unit-tested offline.
#
# OD1-FINAL (a) (#103/7187047817): sub-scan lines use the `subscan_result=`
# namespace (PASS | FINDINGS | FAIL) and NEVER emit `result=CLEAN` or a
# bare `exit=` field — `result=CLEAN` is reserved for th_aggregate alone,
# so a mixed run (one PASS + one FINDINGS sub-scan) cannot be misread as
# clean by any log scraper. Exit-code semantics are unchanged: 183
# findings, 1 errors/fail-closed, 0 clean (rc consumed by th_main).
# th_postprocess <th_exit> <transcript-file> <delta> <ctx>
th_postprocess() {
  local th_exit=$1 transcript=$2 delta=$3 ctx=$4
  local chunks bytes

  if (( th_exit == 183 )); then
    chunks=$(th_parse_chunks "$transcript" || printf '?')
    th_log "subscan_result=FINDINGS chunks=${chunks} ${ctx}"
    cat "$transcript"
    exit 183
  fi
  if (( th_exit != 0 )); then
    th_log "subscan_result=FAIL reason=SCAN-ERROR scanner-exit=${th_exit} ${ctx}"
    cat "$transcript"
    exit 1
  fi

  # th_exit == 0 — R4/D1: fail closed unless the single anchored
  # `finished scanning` summary yields a valid integer chunks value.
  chunks=$(th_parse_chunks "$transcript") || {
    th_log "subscan_result=FAIL reason=MISSING-SCAN-SUMMARY summary_state=$(th_summary_state "$transcript") ${ctx}"
    cat "$transcript"
    exit 1
  }
  bytes=$(th_parse_bytes "$transcript" || printf '?')

  # S1 defense-in-depth: native --fail-on-scan-errors should have converted
  # logged scan errors into exit 1; an exit-0 transcript that still shows
  # errors is a gate mismatch — fail closed, never green.
  if grep -q 'encountered errors during scan' "$transcript"; then
    th_log "subscan_result=FAIL reason=ERROR-GATE-MISMATCH ${ctx}"
    cat "$transcript"
    exit 1
  fi

  # D2: every executed clean REQUIRED scan must have valid positive chunks.
  if (( chunks == 0 )); then
    th_log "subscan_result=FAIL reason=VACUOUS-SCAN chunks=0 delta=${delta} ${ctx}"
    cat "$transcript"
    exit 1
  fi

  th_log "subscan_result=PASS chunks=${chunks} bytes=${bytes} ${ctx}"
  exit 0
}

# OD1-FINAL (a)/(b) (#103/7187047817): the SINGLE terminal aggregate line.
# `result=CLEAN` is emitted here and ONLY here, after every required
# sub-scan has passed; a sub-scan that did not run reports the explicit
# status `skipped` (never a synthetic 0 — closes Antigravity N2). Findings
# (183) take precedence over sub-scan errors (1); both dominate CLEAN.
# Process exit-code behavior is byte-for-byte the pre-revision semantics.
# th_aggregate <hist_rc|''> <merge_rc|''> [ctx...]  ('' = sub-scan skipped)
th_aggregate() {
  local hist_rc=${1:-} merge_rc=${2:-}
  shift 2

  # Unreachable while the NO-TEXT-DELTA gate stands (at least one required
  # scan always executes past it) — but fail closed rather than emit CLEAN.
  if [[ -z "$hist_rc" && -z "$merge_rc" ]]; then
    th_log "result=FAIL reason=AGGREGATE-NO-SCANS ${*}"
    exit 1
  fi
  if [[ "$hist_rc" == "183" || "$merge_rc" == "183" ]]; then
    th_log "result=FINDINGS aggregate exit=183 history_scan_rc=${hist_rc:-skipped} merge_scan_rc=${merge_rc:-skipped} ${*}"
    exit 183
  fi
  if [[ ( -n "$hist_rc" && "$hist_rc" != "0" ) || ( -n "$merge_rc" && "$merge_rc" != "0" ) ]]; then
    th_log "result=FAIL reason=SCAN-OUTCOME aggregate exit=1 history_scan_rc=${hist_rc:-skipped} merge_scan_rc=${merge_rc:-skipped} ${*}"
    exit 1
  fi
  th_log "result=CLEAN aggregate exit=0 history_scan_rc=${hist_rc:-skipped} merge_scan_rc=${merge_rc:-skipped} ${*}"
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

  # ---- temp workspace + trap cleanup on every path (D1) -------------------
  TH_TMPDIR=$(mktemp -d) || th_fail TMP-CREATE-FAILURE
  trap 'th_cleanup' EXIT INT TERM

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

  local RANGE_COMMITS TEXT_DELTA SCAN_RANGE SINCE_SPEC MERGE_REV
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
      # D1: checked parent-geometry probe. rev-list --parents output must be
      # 2 words (plain commit) or 3 (two-parent merge) of 40-hex SHAs; a
      # failed/odd-shaped probe is GEOMETRY-PROBE-FAILURE, never a coerced 0
      # (falsifier F2 nparents class).
      local pout parr nparents p2
      pout=$(git -C "$WS" rev-list --parents -n1 "$HEAD_SHA" 2>/dev/null) || \
        th_fail GEOMETRY-PROBE-FAILURE "head=$HEAD_SHA rev-list-parents-failed"
      read -r -a parr <<<"$pout"
      nparents=${#parr[@]}
      (( nparents == 2 || nparents == 3 )) || \
        th_fail GEOMETRY-PROBE-FAILURE "head=$HEAD_SHA unexpected-parent-count=$nparents"
      for p2 in "${parr[@]}"; do
        th_sha40 "$p2" || th_fail GEOMETRY-PROBE-FAILURE "head=$HEAD_SHA malformed-parent=$p2"
      done
      if (( nparents == 3 )); then   # two-parent merge commit: ^2 must be the PR head
        p2=${parr[2]}
        [[ "$p2" == "$PR_HEAD" ]] || \
          th_fail HEAD-DIVERGENCE "head^2=$p2 != pr-head=$PR_HEAD"
      fi
    fi
    # D1: checked range count — a failing rev-list is COUNT-FAILURE, never
    # an empty string read as 0 commits (EMPTY-RANGE green-lie).
    RANGE_COMMITS=$(th_range_commits "$WS" "${BASE_SHA}..${HEAD_SHA}") || \
      th_fail COUNT-FAILURE "mode=RANGED rev=${BASE_SHA}..${HEAD_SHA}"
    if (( RANGE_COMMITS == 0 )); then
      th_log "result=EMPTY-RANGE base=$BASE_SHA head=$HEAD_SHA range_commits=0 scan=skipped"
      exit 0
    fi
    TEXT_DELTA=$(th_text_delta "$WS" "${BASE_SHA}..${HEAD_SHA}") || \
      th_fail NUMSTAT-PROBE-FAILURE "mode=RANGED rev=${BASE_SHA}..${HEAD_SHA}"
    SCAN_RANGE="range=${BASE_SHA}..${HEAD_SHA}"
    SINCE_SPEC=(--since-commit "$BASE_SHA")
    MERGE_REV="${BASE_SHA}..${HEAD_SHA}"
  else
    # R1 (mandatory pin): FULL_HISTORY must count plain "$HEAD_SHA".
    # "${BASE_SHA}..$HEAD_SHA" with an empty base evaluates to HEAD..HEAD
    # (0 commits) and would misroute initial pushes to EMPTY-RANGE.
    RANGE_COMMITS=$(th_range_commits "$WS" "$HEAD_SHA") || \
      th_fail COUNT-FAILURE "mode=FULL_HISTORY rev=$HEAD_SHA"
    TEXT_DELTA=$(th_text_delta "$WS" "$HEAD_SHA") || \
      th_fail NUMSTAT-PROBE-FAILURE "mode=FULL_HISTORY rev=$HEAD_SHA"
    SCAN_RANGE="range=full-history..${HEAD_SHA}"
    SINCE_SPEC=()
    MERGE_REV="$HEAD_SHA"
  fi

  # ---- OD1 D2: checked merge-hunk extraction (both modes) -----------------
  local MERGE_PATCH="$TH_TMPDIR/merge.patch" MERGE_DELTA
  th_extract_merge_patch "$WS" "$MERGE_PATCH" "$MERGE_REV" || \
    th_fail MERGE-PATCH-PROBE-FAILURE "rev=$MERGE_REV"
  MERGE_DELTA=$(th_merge_hunk_count "$MERGE_PATCH") || \
    th_fail MERGE-HUNK-COUNT-FAILURE "rev=$MERGE_REV"

  th_log "gate event=$EVENT mode=$MODE base=${BASE_SHA:-none} head=$HEAD_SHA range_commits=$RANGE_COMMITS text_delta=$TEXT_DELTA merge_hunks=$MERGE_DELTA merge_scan=$(( MERGE_DELTA > 0 ? 1 : 0 )) image-pinned=yes"

  # D2: NO-TEXT-DELTA is granted ONLY after the checked ordinary delta AND
  # the checked merge-hunk extraction are BOTH empty.
  if (( TEXT_DELTA == 0 && MERGE_DELTA == 0 )); then
    th_log "result=NO-TEXT-DELTA ${SCAN_RANGE} range_commits=$RANGE_COMMITS text_delta=0 merge_hunks=0 scan=skipped receipt=binary-empty-mergeclean-only"
    exit 0
  fi

  # ---- scanner invocation (E1/E2/E3/S5 + OD1 D2) --------------------------
  # Two REQUIRED scans, aggregated with NO intermediate CLEAN/exit 0:
  #   history    — trufflehog git over the range/full history (unchanged;
  #                required whenever the checked ordinary text delta > 0)
  #   merge-patch — trufflehog filesystem over the extracted combined merge
  #                patch in the SAME pinned image and policy (required
  #                whenever the checked merge-hunk count > 0)
  local -a base_docker_args=(run --rm)
  local -a hist_docker_args=("${base_docker_args[@]}" -v "${WS}:/repo:ro")
  [[ -n "$CFG" ]] && hist_docker_args+=(-v "${CFG}:/config.yml:ro")
  hist_docker_args+=(
    "$TH_IMAGE"
    git file:///repo
    --branch "$HEAD_SHA"
    "${SINCE_SPEC[@]}"
    --no-update
    --fail
    --fail-on-scan-errors
  )
  [[ -n "$CFG" ]] && hist_docker_args+=(--config /config.yml)
  (( NO_VERIFY )) && hist_docker_args+=(--no-verification)
  hist_docker_args+=(--results "$RESULTS_MODE")

  local -a merge_docker_args=("${base_docker_args[@]}" -v "${TH_TMPDIR}:/scan:ro")
  [[ -n "$CFG" ]] && merge_docker_args+=(-v "${CFG}:/config.yml:ro")
  merge_docker_args+=(
    "$TH_IMAGE"
    filesystem /scan/merge.patch
    --no-update
    --fail
    --fail-on-scan-errors
  )
  [[ -n "$CFG" ]] && merge_docker_args+=(--config /config.yml)
  (( NO_VERIFY )) && merge_docker_args+=(--no-verification)
  merge_docker_args+=(--results "$RESULTS_MODE")

  # OD1-FINAL (b): a sub-scan that does not execute keeps the EMPTY value —
  # th_aggregate renders it as the explicit status `skipped`, never 0.
  local HIST_RC='' MERGE_RC='' th_exit
  if (( TEXT_DELTA > 0 )); then
    docker "${hist_docker_args[@]}" >"$TH_TMPDIR/history.log" 2>&1
    th_exit=$?
    ( th_postprocess "$th_exit" "$TH_TMPDIR/history.log" "$TEXT_DELTA" \
        "scan=history event=$EVENT mode=$MODE ${SCAN_RANGE} range_commits=$RANGE_COMMITS" )
    HIST_RC=$?
  fi
  if (( MERGE_DELTA > 0 )); then
    docker "${merge_docker_args[@]}" >"$TH_TMPDIR/merge.log" 2>&1
    th_exit=$?
    ( th_postprocess "$th_exit" "$TH_TMPDIR/merge.log" "$MERGE_DELTA" \
        "scan=merge-patch event=$EVENT mode=$MODE ${SCAN_RANGE} merge_hunks=$MERGE_DELTA" )
    MERGE_RC=$?
  fi

  # ---- D2/OD1-FINAL (a)+(b): single terminal aggregate --------------------
  # result=CLEAN lives ONLY on this line; skipped sub-scans print `skipped`;
  # any FINDINGS sub-scan forces 183, any errored sub-scan forces 1, and a
  # mixed PASS+FINDINGS run emits the token CLEAN nowhere.
  th_aggregate "$HIST_RC" "$MERGE_RC" \
    "event=$EVENT mode=$MODE ${SCAN_RANGE} text_delta=$TEXT_DELTA merge_hunks=$MERGE_DELTA"
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  th_main "$@"
fi
