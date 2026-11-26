#!/usr/bin/env bash
# =============================================================================
# test_wrapper_units.sh — offline unit tests for scripts/ci_trufflehog_scan.sh
# (zero docker, zero network). Covers:
#   - summary parsing incl. the R4 fail-closed MISSING-SCAN-SUMMARY negative
#   - OD1 D1 anchored-summary parsing: missing / malformed / ambiguous /
#     unanchored-chunks negatives (parser controls, #103/7183229601)
#   - every th_postprocess branch (FINDINGS/SCAN-ERROR/MISSING-SCAN-SUMMARY/
#     ERROR-GATE-MISMATCH/VACUOUS-SCAN/PASS) under the OD1-FINAL
#     subscan_result= namespace — no result=CLEAN and no bare exit= on any
#     sub-scan line (#103/7187047817 pin (a))
#   - th_aggregate (OD1-FINAL pins (a)+(b)): result=CLEAN reserved for the
#     single final aggregate line; mixed history-PASS + merge-FINDINGS
#     emits CLEAN nowhere and exits 183; skipped sub-scans report the
#     explicit status `skipped`, never a synthetic 0; findings precedence
#     over sub-scan errors preserved
#   - OD1 D1 checked-probe negatives: uint validation, failing git count /
#     numstat / merge-extraction producers (M2/M3 offline)
#   - OD1 D1 trap/cleanup control
#   - OD1 D2 merge-hunk counting: combined (--cc) hunks vs clean merges, on
#     crafted patches AND the pinned evil-merge fixture
#   - event-SHA matrix routing that fails or exits BEFORE the docker call
#     (BEFORE-MISSING, BASE-UNRESOLABLE, BASE-NON-ANCESTOR, HEAD-DIVERGENCE,
#     EVENT-UNSUPPORTED, EMPTY-RANGE, NO-TEXT-DELTA)
#   - OD1 M2/M3 end-to-end: PATH-shimmed failing git probes exit 1 with
#     named reasons — never the EMPTY-RANGE / NO-TEXT-DELTA green-lies.
#     OD1-FINAL pin (d): the shim resolves the REAL git executable via
#     `command -v git` BEFORE any PATH shim is installed (portable across
#     Ubuntu /usr/bin/git and Windows Git Bash /mingw64/bin/git — the
#     previously hardcoded /usr/bin/git failed M2/M3/M3b/M2g on Windows)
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
  [[ $rc -eq $want ]] && ok "$desc (rc=$rc)" || bad "$desc (want rc=$want got rc=$rc)"
}

echo "== th_is_zero_sha / th_sha40 =="
check "40 zeros is zero-sha"        th_is_zero_sha 0000000000000000000000000000000000000000
expect_rc 1 "nonzero sha is not zero-sha" th_is_zero_sha f62b8b7319e4300e875459689e87234e96cdd366
expect_rc 1 "empty is not zero-sha"       th_is_zero_sha ""
check "40-hex is sha40"             th_sha40 f62b8b7319e4300e875459689e87234e96cdd366
expect_rc 1 "7-char is not sha40"         th_sha40 f62b8b7
expect_rc 1 "uppercase is not sha40"      th_sha40 F62B8B7319E4300E875459689E87234E96CDD366

echo "== th_uint_valid (D1: reject invalid integers BEFORE arithmetic) =="
check    "0 is a valid uint"        th_uint_valid 0
check    "42 is a valid uint"       th_uint_valid 42
check    "3187 is a valid uint"     th_uint_valid 3187
expect_rc 1 "empty is invalid"            th_uint_valid ""
expect_rc 1 "letters are invalid"         th_uint_valid "many"
expect_rc 1 "negative is invalid"         th_uint_valid "-1"
expect_rc 1 "float is invalid"            th_uint_valid "1.5"
expect_rc 1 "leading space is invalid"    th_uint_valid " 3"
expect_rc 1 "hex is invalid"              th_uint_valid "0x10"

echo "== th_parse_chunks (R4 + OD1 D1 ANCHORED fail-closed parsing) =="
T=$(mktemp -d)
printf '2026-11-24T07:46:20Z\tinfo-0\ttrufflehog\tfinished scanning\t{"chunks": 3187, "bytes": 7072407, "verified_secrets": 0}\n' >"$T/hosted.txt"
[ "$(th_parse_chunks "$T/hosted.txt")" = "3187" ] && ok "hosted transcript parses chunks=3187" || bad "hosted transcript parse"
printf '2026-11-24T07:46:20Z\tinfo-0\ttrufflehog\tfinished scanning\t{"chunks": 0, "bytes": 0}\n' >"$T/zero.txt"
[ "$(th_parse_chunks "$T/zero.txt")" = "0" ] && ok "anchored chunks=0 parses as 0 (valid integer)" || bad "anchored chunks=0 parse"
printf 'no summary at all\njust log noise\n' >"$T/missing.txt"
expect_rc 1 "missing summary fails (MISSING-SCAN-SUMMARY negative)" th_parse_chunks "$T/missing.txt"
printf 'noise {"chunks": 5}\nmore noise {"chunks": 9}\n' >"$T/unanchored.txt"
expect_rc 1 "chunks on NON-summary lines are ignored (anchor negative; pre-OD1 last-wins withdrawn)" th_parse_chunks "$T/unanchored.txt"
printf 'trufflehog\tfinished scanning\t{"chunks": "many"}\n' >"$T/garbage.txt"
expect_rc 1 "non-integer chunks on the summary line fails (malformed)" th_parse_chunks "$T/garbage.txt"
printf 'trufflehog\tfinished scanning\t{"job": 1}\n' >"$T/nokey.txt"
expect_rc 1 "summary line without a chunks key fails (malformed)" th_parse_chunks "$T/nokey.txt"
printf 'first\tfinished scanning\t{"chunks": 5}\nsecond\tfinished scanning\t{"chunks": 9}\n' >"$T/two.txt"
expect_rc 1 "two summary lines fail (ambiguous)" th_parse_chunks "$T/two.txt"

echo "== th_parse_bytes (same anchor) =="
printf 'trufflehog\tfinished scanning\t{"chunks": 4, "bytes": 100}\n' >"$T/bytes.txt"
[ "$(th_parse_bytes "$T/bytes.txt")" = "100" ] && ok "anchored bytes=100 parses" || bad "anchored bytes parse"
printf 'noise {"bytes": 999}\n' >"$T/bytes_unanchored.txt"
expect_rc 1 "bytes on non-summary line ignored (anchor negative)" th_parse_bytes "$T/bytes_unanchored.txt"

echo "== th_postprocess branches (OD1-FINAL (a): subscan_result= namespace; result=CLEAN reserved for th_aggregate) =="
CTX="event=test mode=TEST ctx"
printf '...finished scanning\t{"chunks": 4, "bytes": 100}\nfound unverified secret\n' >"$T/findings.txt"
OUT=$( (th_postprocess 183 "$T/findings.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 183 && "$OUT" == *subscan_result=FINDINGS* ]] && ok "183 -> subscan_result=FINDINGS rc=183" || bad "183 branch rc=$RC"
[[ "$OUT" != *"TH-GATE result="* ]] && ok "sub-scan FINDINGS line carries no process-level result= token" || bad "sub-scan FINDINGS leaked a TH-GATE result= line"
printf 'docker: pull error\n' >"$T/err.txt"
OUT=$( (th_postprocess 125 "$T/err.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *SCAN-ERROR* ]] && ok "125 -> subscan_result=FAIL reason=SCAN-ERROR rc=1" || bad "scan-error branch rc=$RC"
printf 'truncated output, no summary\n' >"$T/nosum.txt"
OUT=$( (th_postprocess 0 "$T/nosum.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *MISSING-SCAN-SUMMARY* ]] && ok "exit0 no summary -> MISSING-SCAN-SUMMARY rc=1 (R4 negative)" || bad "missing-summary branch rc=$RC"
printf 'noise {"chunks": 7}\n' >"$T/onlynoise.txt"
OUT=$( (th_postprocess 0 "$T/onlynoise.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *MISSING-SCAN-SUMMARY*summary_state=missing* ]] && ok "exit0 unanchored chunks only -> MISSING-SCAN-SUMMARY summary_state=missing (D1 anchor)" || bad "anchor state branch rc=$RC"
printf 'finished scanning\t{"chunks": 0, "bytes": 0}\n' >"$T/vac.txt"
OUT=$( (th_postprocess 0 "$T/vac.txt" 3 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *VACUOUS-SCAN* ]] && ok "exit0 chunks=0 delta>0 -> VACUOUS-SCAN rc=1" || bad "vacuous branch rc=$RC"
printf 'error\ttrufflehog\tencountered errors during scan\t{"job":1}\nfinished scanning\t{"chunks": 3, "bytes": 50}\n' >"$T/mismatch.txt"
OUT=$( (th_postprocess 0 "$T/mismatch.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *ERROR-GATE-MISMATCH* ]] && ok "exit0 with logged errors -> ERROR-GATE-MISMATCH rc=1 (S1 defense)" || bad "mismatch branch rc=$RC"
printf 'finished scanning\t{"chunks": 5, "bytes": 900}\n' >"$T/clean.txt"
OUT=$( (th_postprocess 0 "$T/clean.txt" 2 "$CTX") 2>&1 ); RC=$?
[[ $RC -eq 0 && "$OUT" == *subscan_result=PASS* ]] && ok "exit0 chunks=5 -> subscan_result=PASS rc=0" || bad "clean branch rc=$RC"
[[ "$OUT" != *result=CLEAN* ]] && ok "sub-scan clean line does NOT emit result=CLEAN (reserved for the final aggregate)" || bad "sub-scan leaked result=CLEAN"
[[ "$OUT" != *exit=0* ]] && ok "sub-scan clean line carries no bare exit=0 (no intermediate exit-0 ambiguity)" || bad "sub-scan leaked a bare exit=0"

echo "== th_aggregate (OD1-FINAL (a)+(b): CLEAN only on the final aggregate; skipped is explicit) =="
AGG_CTX="event=test mode=TEST range=t text_delta=1 merge_hunks=1"
OUT=$( (th_aggregate 0 183 "$AGG_CTX") 2>&1 ); RC=$?
[[ $RC -eq 183 && "$OUT" == *"TH-GATE result=FINDINGS aggregate exit=183"* ]] && ok "mixed history-PASS + merge-FINDINGS -> aggregate FINDINGS rc=183" || bad "agg mixed rc=$RC"
[[ "$OUT" != *CLEAN* ]] && ok "mixed PASS+FINDINGS run emits the token CLEAN nowhere" || bad "mixed aggregate leaked CLEAN"
OUT=$( (th_aggregate 0 0 "$AGG_CTX") 2>&1 ); RC=$?
[[ $RC -eq 0 && "$OUT" == *"TH-GATE result=CLEAN aggregate exit=0"* ]] && ok "all-required-passed -> single CLEAN aggregate rc=0" || bad "agg clean rc=$RC"
OUT=$( (th_aggregate '' 0 "$AGG_CTX") 2>&1 ); RC=$?
[[ $RC -eq 0 && "$OUT" == *history_scan_rc=skipped* && "$OUT" == *"result=CLEAN aggregate"* ]] && ok "history skipped -> history_scan_rc=skipped, CLEAN aggregate preserved" || bad "agg hist-skip rc=$RC"
OUT=$( (th_aggregate 0 '' "$AGG_CTX") 2>&1 ); RC=$?
[[ $RC -eq 0 && "$OUT" == *merge_scan_rc=skipped* ]] && ok "merge skipped -> merge_scan_rc=skipped (never a synthetic 0)" || bad "agg merge-skip rc=$RC"
OUT=$( (th_aggregate '' 183 "$AGG_CTX") 2>&1 ); RC=$?
[[ $RC -eq 183 && "$OUT" == *history_scan_rc=skipped* && "$OUT" == *"result=FINDINGS aggregate"* ]] && ok "history-skipped + merge FINDINGS -> 183 with explicit skipped status" || bad "agg skip-find rc=$RC"
OUT=$( (th_aggregate 1 0 "$AGG_CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *SCAN-OUTCOME* ]] && ok "history sub-scan error -> FAIL reason=SCAN-OUTCOME rc=1" || bad "agg err rc=$RC"
OUT=$( (th_aggregate 183 1 "$AGG_CTX") 2>&1 ); RC=$?
[[ $RC -eq 183 && "$OUT" == *"result=FINDINGS aggregate"* ]] && ok "findings precedence preserved (183 beats a sub-scan error 1)" || bad "agg precedence rc=$RC"
OUT=$( (th_aggregate '' '' "$AGG_CTX") 2>&1 ); RC=$?
[[ $RC -eq 1 && "$OUT" == *AGGREGATE-NO-SCANS* ]] && ok "zero executed scans is a named failure, never a silent CLEAN" || bad "agg no-scans rc=$RC"

echo "== th_merge_hunk_count (OD1 D2 combined-diff hunk counting) =="
cat >"$T/evil.patch" <<'EOF'
diff --cc clean.txt
index 293a1f7,293a1f7..e391433
--- a/clean.txt
+++ b/clean.txt
@@@ -1,1 -1,1 +1,2 @@@
  benign clean text for the out-of-range control
++TRUFFLEHOG-SYNTHETIC-CONTROL-EVILMERGEMARKER00001
EOF
[ "$(th_merge_hunk_count "$T/evil.patch")" = "1" ] && ok "combined '++' hunk line counted" || bad "evil patch hunk count"
cat >"$T/clean.patch" <<'EOF'
diff --cc benign2.txt
index 1234567,1234567..89abcde
--- a/benign2.txt
+++ b/benign2.txt
@@@ -1,1 -1,1 +1,2 @@@
  benign side text
++headers are not hunks
EOF
# (crafted: a clean merge emits NOTHING at all — headers-only must count 0)
cat >"$T/headers.patch" <<'EOF'
diff --cc benign2.txt
index 1234567,1234567..89abcde
--- a/benign2.txt
+++ b/benign2.txt
EOF
[ "$(th_merge_hunk_count "$T/headers.patch")" = "0" ] && ok "headers-only patch counts 0 (no @@ hunk seen)" || bad "headers-only hunk count"
: >"$T/empty.patch"
[ "$(th_merge_hunk_count "$T/empty.patch")" = "0" ] && ok "empty patch (clean merge) counts 0" || bad "empty patch hunk count"
cat >"$T/mixed.patch" <<'EOF'
diff --cc f.txt
index 111,222..333
--- a/f.txt
+++ b/f.txt
@@@ -1,2 -1,2 +1,3 @@@
  context line
 +added vs parent2 only
- removed vs parent1 only
++added vs both parents
EOF
[ "$(th_merge_hunk_count "$T/mixed.patch")" = "3" ] && ok "mixed ' +', '- ', '++' content lines all counted; context excluded" || bad "mixed patch hunk count"

echo "== OD1 D1 checked-probe negatives (M2/M3 offline: failing git producers) =="
expect_rc 1 "th_range_commits on broken repo fails (COUNT-FAILURE class, F2)" th_range_commits /nonexistent-repo-xyz HEAD
expect_rc 1 "th_text_delta on broken repo fails (NUMSTAT-PROBE-FAILURE class, F3)" th_text_delta /nonexistent-repo-xyz HEAD
expect_rc 1 "th_extract_merge_patch on broken repo fails (MERGE-PATCH-PROBE-FAILURE class)" th_extract_merge_patch /nonexistent-repo-xyz "$T/np.patch" HEAD

echo "== OD1 D1 trap/cleanup control =="
TRAPDIR=$(mktemp -d)
TH_TMPDIR="$TRAPDIR"
th_cleanup
[[ ! -e "$TRAPDIR" ]] && ok "th_cleanup removes TH_TMPDIR (trap target)" || bad "th_cleanup did not remove TH_TMPDIR"
unset TH_TMPDIR
th_cleanup && ok "th_cleanup is a safe no-op with TH_TMPDIR unset" || bad "th_cleanup no-op failed"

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
# NO-TEXT-DELTA: binary+empty-only range with NO merge hunks (exits before docker)
OUT=$("${W[@]}" --event push --before "$CLEAN" --head "$BE" 2>&1); RC=$?
[[ $RC -eq 0 && "$OUT" == *NO-TEXT-DELTA* ]] && ok "binary/empty-only, merge-clean -> NO-TEXT-DELTA rc=0" || bad "no-text-delta rc=$RC"
[[ "$OUT" == *merge_hunks=0* ]] && ok "NO-TEXT-DELTA receipt records merge_hunks=0 (D2 both-empty gate)" || bad "no-text-delta merge_hunks receipt missing"
[[ "$OUT" != *subscan_result=* ]] && ok "NO-TEXT-DELTA runs ZERO sub-scans (no subscan_result= line emitted)" || bad "no-text-delta emitted a sub-scan line"
# bad head
OUT=$("${W[@]}" --event push --before "$ROOT" --head "$BAD" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *HEAD-UNRESOLABLE* ]] && ok "bad head -> HEAD-UNRESOLABLE" || bad "head-unresolvable rc=$RC"

echo "== OD1 D2 merge-hunk pins on the pinned fixture graph =="
th_extract_merge_patch "$WS" "$T/fix_evil.patch" "${MERGE}..${EVILM}" \
  && ok "merge-patch extraction on evil range succeeds (checked)" || bad "evil-range extraction"
[ "$(th_merge_hunk_count "$T/fix_evil.patch")" -gt 0 ] \
  && ok "EVILM range: combined merge hunks > 0 (marker visible to D2)" || bad "EVILM hunk count"
th_extract_merge_patch "$WS" "$T/fix_cleanm.patch" "${EVDEL}..${CLEANM}" \
  && ok "merge-patch extraction on clean-merge range succeeds" || bad "cleanm extraction"
[ "$(th_merge_hunk_count "$T/fix_cleanm.patch")" -eq 0 ] \
  && ok "CLEANM range: clean merge has ZERO combined hunks (no merge scan)" || bad "CLEANM hunk count"
th_extract_merge_patch "$WS" "$T/fix_bemerge.patch" "${BE}..${MERGE}" \
  && [ "$(th_merge_hunk_count "$T/fix_bemerge.patch")" -eq 0 ] \
  && ok "pre-existing MERGE (clean --no-ff) has ZERO combined hunks (old lanes unaffected)" || bad "old MERGE hunk count"
th_extract_merge_patch "$WS" "$T/fix_full.patch" "$EVDEL" \
  && [ "$(th_merge_hunk_count "$T/fix_full.patch")" -gt 0 ] \
  && ok "FULL_HISTORY rev (plain HEAD): evil merge hunks still extracted (R1-form pin)" || bad "full-history hunk count"
TD_EVIL=$(th_text_delta "$WS" "${MERGE}..${EVILM}")
TD_EVILB=$(th_text_delta "$WS" "${MERGE}..${EVILB}")
[[ "$TD_EVIL" -eq 0 && "$TD_EVILB" -eq 1 ]] \
  && ok "F1 blind spot pinned: text_delta(evil-only)=0 but text_delta(+benign)=1" || bad "F1 pins evil=$TD_EVIL evilb=$TD_EVILB"
# D2 gate receipt: the evil-only range must NOT be NO-TEXT-DELTA — it must
# reach the scanner stage. docker is unavailable/fake here, so the expected
# outcome is a SCAN-ERROR (docker missing) or a real scan (docker present);
# NEVER result=NO-TEXT-DELTA. Assert the negative only.
OUT=$("${W[@]}" --event push --before "$MERGE" --head "$EVILM" 2>&1); RC=$?
if [[ "$OUT" != *NO-TEXT-DELTA* ]]; then
  ok "evil-merge-only range is NOT skipped as NO-TEXT-DELTA (reaches scanner stage; rc=$RC)"
else
  bad "evil-merge-only range was skipped as NO-TEXT-DELTA (D2 gate violated)"
fi
[[ "$OUT" == *merge_hunks=1* ]] && ok "gate line reports merge_hunks=1 on the evil range" || bad "gate line merge_hunks missing"

echo "== OD1 M2/M3 end-to-end: failing git probes exit 1 with named reasons =="
SHIM=$(mktemp -d)
# OD1-FINAL pin (d) (#103/7187047817): resolve the REAL git executable via
# `command -v git` BEFORE any PATH shim is installed. The previously
# hardcoded /usr/bin/git failed the four shim-based units (M2/M3/M3b/M2g)
# on Windows Git Bash, where git lives at /mingw64/bin/git; resolving via
# command -v makes the offline suite portable (Ubuntu /usr/bin/git,
# Windows Git Bash /mingw64/bin/git).
REAL_GIT=$(command -v git) || bad "command -v git failed to resolve the real executable"
[[ -n "$REAL_GIT" && -x "$REAL_GIT" ]] \
  && ok "REAL_GIT resolved via command -v before any PATH shim: $REAL_GIT" \
  || bad "REAL_GIT resolution: '${REAL_GIT:-empty}'"
make_shim() { # make_shim <failure-pattern> — installs $SHIM/git failing that pattern
  printf '#!/usr/bin/env bash\ncase " $* " in *" %s "*) exit 128;; esac\nexec %q "$@"\n' "$1" "$REAL_GIT" >"$SHIM/git"
  chmod +x "$SHIM/git"
}
# M2: rev-list count failure — pre-OD1 this coerced to EMPTY-RANGE exit 0 (F2)
make_shim 'rev-list'
OUT=$(PATH="$SHIM:$PATH" "${W[@]}" --event push --before "$ROOT" --head "$ADD" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *COUNT-FAILURE* ]] && ok "M2 failing rev-list -> exit 1 COUNT-FAILURE (was EMPTY-RANGE green-lie)" || bad "M2 rc=$RC out=$OUT"
# M3: failing numstat producer — pre-OD1 this coerced to NO-TEXT-DELTA exit 0 (F3)
make_shim '--numstat'
OUT=$(PATH="$SHIM:$PATH" "${W[@]}" --event push --before "$ROOT" --head "$ADD" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *NUMSTAT-PROBE-FAILURE* ]] && ok "M3 failing log producer -> exit 1 NUMSTAT-PROBE-FAILURE (was NO-TEXT-DELTA green-lie)" || bad "M3 rc=$RC out=$OUT"
# M3b: failing merge-patch producer
make_shim '--merges'
OUT=$(PATH="$SHIM:$PATH" "${W[@]}" --event push --before "$ROOT" --head "$ADD" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *MERGE-PATCH-PROBE-FAILURE* ]] && ok "M3b failing merge-patch producer -> exit 1 MERGE-PATCH-PROBE-FAILURE" || bad "M3b rc=$RC out=$OUT"
# Geometry probe failure (M2 class): rev-list --parents fails on the PR lane
make_shim '--parents'
OUT=$(PATH="$SHIM:$PATH" "${W[@]}" --event pull_request --base "$BE" --pr-head "$SIDE" --head "$MERGE" 2>&1); RC=$?
[[ $RC -eq 1 && "$OUT" == *GEOMETRY-PROBE-FAILURE* ]] && ok "M2-geometry failing rev-list --parents -> exit 1 GEOMETRY-PROBE-FAILURE" || bad "M2g rc=$RC out=$OUT"
rm -rf "$SHIM"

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
