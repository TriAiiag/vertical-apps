#!/usr/bin/env bash
# =============================================================================
# test_wrapper_units.sh — offline unit tests for scripts/ci_trufflehog_scan.sh
# (zero docker, zero network). Covers:
#   - summary parsing incl. the R4 fail-closed MISSING-SCAN-SUMMARY negative
#   - every th_postprocess branch (FINDINGS/SCAN-ERROR/MISSING-SCAN-SUMMARY/
#     ERROR-GATE-MISMATCH/VACUOUS-SCAN/CLEAN)
#   - event-SHA matrix routing that fails or exits BEFORE the docker call
#     (BEFORE-MISSING, BASE-UNRESOLABLE, BASE-NON-ANCESTOR, HEAD-DIVERGENCE,
#     EVENT-UNSUPPORTED, EMPTY-RANGE, NO-TEXT-DELTA)
#   - the R1 / R2 / R4 pins on the deterministic fixture graph
# The docker-backed paths are exercised hosted by
# .github/workflows/secret-scan-controls.yml.
# =============================================================================
set -uo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
WRAPPER="$HERE/../../scripts/ci_trufflehog_scan.sh"
# shellcheck source=../../scripts/ci_trufflehog_scan.sh
source "$WRAPPER"

PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok  - $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL- $1"; }
check() { # check <desc> <cmd...>
  local desc=$1; shift
  if "$@" >/dev/null 2>&1; then ok "$desc"; else bad "$desc"; fi
}
expect_rc() { # expect_rc <want> <desc> <cmd...>
  local want=$1 desc=$2; shift 2
  "$@" >/dev/null 2>&1
  local rc=$?
  [[ $rc -eq $want ]] && ok "$desc (rc=$rc)" || bad "$desc (want rc=$want got $rc)"
}

echo "== th_is_zero_sha / th_sha40 =="
check "40 zeros is zero-sha"        th_is_zero_sha 0000000000000000000000000000000000000000
expect_rc 1 "nonzero sha is not zero-sha" th_is_zero_sha f62b8b7319e4300e875459689e87234e96cdd366
expect_rc 1 "empty is not zero-sha"       th_is_zero_sha ""
check "40-hex is sha40"             th_sha40 f62b8b7319e4300e875459689e87234e96cdd366
expect_rc 1 "7-char is not sha40"         th_sha40 f62b8b7
expect_rc 1 "uppercase is not sha40"      th_sha40 F62B8B7319E4300E875459689E87234E96CDD366

echo "== th_parse_chunks (R4 fail-closed parsing) =="
T=$(mktemp -d)
printf '2026-11-24T07:46:20Z\tinfo-0\ttrufflehog\tfinished scanning\t{"chunks": 3187, "bytes": 7072407, "verified_secrets": 0}\n' >"$T/hosted.txt"
[ "$(th_parse_chunks "$T/hosted.txt")" = "3187" ] && ok "hosted transcript parses chunks=3187" || bad "hosted transcript parse"
printf '{"chunks": 0, "bytes": 0}\n' >"$T/zero.txt"
[ "$(th_parse_chunks "$T/zero.txt")" = "0" ] && ok "chunks=0 parses as 0 (valid integer)" || bad "chunks=0 parse"
printf 'no summary at all\njust log noise\n' >"$T/missing.txt"
expect_rc 1 "missing summary fails (MISSING-SCAN-SUMMARY negative)" th_parse_chunks "$T/missing.txt"
printf '{"chunks": "many"}\n' >"$T/garbage.txt"
expect_rc 1 "non-integer chunks fails" th_parse_chunks "$T/garbage.txt"
printf 'first {"chunks": 5}\nlast {"chunks": 9}\n' >"$T/two.txt"
[ "$(th_parse_chunks "$T/two.txt")" = "9" ] && ok "multiple summaries take the last" || bad "last-summary selection"

echo "== th_postprocess branches =="
CTX="event=test mode=TEST ctx"
printf '...finished scanning\t{"chunks": 4, "bytes": 100}\nfound unverified secret\n' >"$T/findings.txt"
OUT=$( (th_postprocess 183 "$T/findings.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 183 && "$OUT" == *FINDINGS* ]] && ok "183 -> FINDINGS rc=183" || bad "183 branch rc=$RC"
printf 'docker: pull error\n' >"$T/err.txt"
OUT=$( (th_postprocess 125 "$T/err.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *SCAN-ERROR* ]] && ok "125 -> SCAN-ERROR rc=1" || bad "scan-error branch rc=$RC"
printf 'truncated output, no summary\n' >"$T/nosum.txt"
OUT=$( (th_postprocess 0 "$T/nosum.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *MISSING-SCAN-SUMMARY* ]] && ok "exit0 no summary -> MISSING-SCAN-SUMMARY rc=1 (R4 negative)" || bad "missing-summary branch rc=$RC"
printf 'finished scanning\t{"chunks": 0, "bytes": 0}\n' >"$T/vac.txt"
OUT=$( (th_postprocess 0 "$T/vac.txt" 3 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *VACUOUS-SCAN* ]] && ok "exit0 chunks=0 text_delta>0 -> VACUOUS-SCAN rc=1" || bad "vacuous branch rc=$RC"
printf 'error\ttrufflehog\tencountered errors during scan\t{"job":1}\nfinished scanning\t{"chunks": 3, "bytes": 50}\n' >"$T/mismatch.txt"
OUT=$( (th_postprocess 0 "$T/mismatch.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *ERROR-GATE-MISMATCH* ]] && ok "exit0 with logged errors -> ERROR-GATE-MISMATCH rc=1 (S1 defense)" || bad "mismatch branch rc=$RC"
printf 'finished scanning\t{"chunks": 5, "bytes": 900}\n' >"$T/clean.txt"
OUT=$( (th_postprocess 0 "$T/clean.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 0 && "$OUT" == *result=CLEAN* ]] && ok "exit0 chunks=5 -> CLEAN rc=0" || bad "clean branch rc=$RC"

echo "== fixture + matrix routing (guards run BEFORE any docker call) =="
FIX=$(mktemp -d)
bash "$HERE/build_fixtures.sh" "$FIX" >/dev/null 2>&1 || { bad "fixture build"; }
WS="$FIX/ws"
# shellcheck disable=SC1091
source "$FIX/shas.env"

W=(bash "$WRAPPER" --workspace "$WS")
# N2: push without before
OUT=$("${W[@]}" --event push --before "" --head "$ADD" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *BEFORE-MISSING* ]] && ok "N2 push before='' -> BEFORE-MISSING" || bad "N2 rc=$RC"
# N1: unresolvable base
OUT=$("${W[@]}" --event push --before "$BAD" --head "$ADD" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *BASE-UNRESOLABLE* ]] && ok "N1 bad base -> BASE-UNRESOLABLE" || bad "N1 rc=$RC"
# non-ancestor base
OUT=$("${W[@]}" --event push --before "$MERGE" --head "$CLEAN" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *BASE-NON-ANCESTOR* ]] && ok "base not ancestor -> BASE-NON-ANCESTOR" || bad "non-ancestor rc=$RC"
# PR-lane divergence: pr-head not ancestor of head
OUT=$("${W[@]}" --event pull_request --base "$ROOT" --pr-head "$BE" --head "$ADD" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *HEAD-DIVERGENCE* ]] && ok "pr-head not ancestor -> HEAD-DIVERGENCE" || bad "divergence rc=$RC"
# PR-lane wrong second parent: head=MERGE (2 parents, ^2=SIDE) but pr-head=CLEAN
OUT=$("${W[@]}" --event pull_request --base "$BE" --pr-head "$CLEAN" --head "$MERGE" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *HEAD-DIVERGENCE* ]] && ok "head^2 != pr-head -> HEAD-DIVERGENCE" || bad "merge-parent rc=$RC"
# unsupported event
OUT=$("${W[@]}" --event schedule --head "$ADD" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *EVENT-UNSUPPORTED* ]] && ok "unknown event -> EVENT-UNSUPPORTED" || bad "event branch rc=$RC"
# EMPTY-RANGE: before == head
OUT=$("${W[@]}" --event push --before "$ADD" --head "$ADD" 2>&1); RC=$?
[[ $RC -eq 0 && "$OUT" == *EMPTY-RANGE* ]] && ok "before==head -> EMPTY-RANGE rc=0" || bad "empty-range rc=$RC"
# NO-TEXT-DELTA: binary+empty-only range (exits before docker)
OUT=$("${W[@]}" --event push --before "$CLEAN" --head "$BE" 2>&1); RC=$?
[[ $RC -eq 0 && "$OUT" == *NO-TEXT-DELTA* ]] && ok "binary/empty-only -> NO-TEXT-DELTA rc=0" || bad "no-text-delta rc=$RC"
# bad head
OUT=$("${W[@]}" --event push --before "$ROOT" --head "$BAD" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *HEAD-UNRESOLABLE* ]] && ok "bad head -> HEAD-UNRESOLABLE" || bad "head-unresolvable rc=$RC"

echo "== R1 / R2 / R4 pins on the pinned fixture =="
# R1: the buggy empty-base two-dot form must count 0 (documenting the pin),
# the fixed plain-HEAD form counts the real history.
BUGGY=$(git -C "$WS" rev-list --count "..${MERGE}" 2>/dev/null || echo 0)
FIXED=$(th_range_commits "$WS" "$MERGE")
[[ "$BUGGY" == "0" && "$FIXED" -gt 0 ]] && ok "R1: two-dot-empty=0 vs plain-HEAD=$FIXED" || bad "R1 pin buggy=$BUGGY fixed=$FIXED"
# R2: P1-out-of-range must be NON-vacuous; NO-TEXT-DELTA must be vacuous.
TD_OUT=$(th_text_delta "$WS" "${DEL}..${CLEAN}")
TD_BIN=$(th_text_delta "$WS" "${CLEAN}..${BE}")
[[ "$TD_OUT" -gt 0 && "$TD_BIN" -eq 0 ]] && ok "R2: out-of-range text_delta=$TD_OUT, binary text_delta=$TD_BIN" || bad "R2 pin out=$TD_OUT bin=$TD_BIN"
# R4: ancestry + second-parent on the merge fixture; equality must fail.
th_is_ancestor "$WS" "$SIDE" "$MERGE" && ok "R4: SIDE is ancestor of MERGE" || bad "R4 ancestry"
[ "$(git -C "$WS" rev-parse "${MERGE}^2")" = "$SIDE" ] && ok "R4: MERGE^2 == SIDE" || bad "R4 second parent"
if [[ "$MERGE" == "$SIDE" ]]; then bad "R4 equality should not hold"; else ok "R4: HEAD==PR_HEAD equality does NOT hold (would fail every PR)"; fi

rm -rf "$T" "$FIX"
echo
echo "unit tests: PASS=$PASS FAIL=$FAIL"
[[ $FAIL -eq 0 ]] || exit 1
exit 0
