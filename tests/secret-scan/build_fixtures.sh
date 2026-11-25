#!/usr/bin/env bash
# =============================================================================
# build_fixtures.sh — deterministic E4 fixture graph (R2-amended)
#
# Graph (issue #103 authority chain, R2 pin in #103/7149307783):
#   main:  root -> add-marker -> delete-marker -> clean-text -> binary+empty
#   side:  delete-marker -> side-marker (PR-lane marker)
#   merge: side --no-ff into main after binary+empty  (PR merge-ref shape)
#
# Five pinned (BASE,HEAD) pairs (R2) + PR-lane + initial-push controls:
#   N1              base=0000...00c1 (nonexistent)  -> BASE-UNRESOLABLE
#   N2              push before=""                   -> BEFORE-MISSING
#   P1-in-range     push before=ROOT   head=ADD      -> 183, chunks>0
#   P1-AD           push before=ROOT   head=DEL      -> 183 (add-then-delete)
#   P1-out-of-range push before=DEL    head=CLEAN    -> 0, text_delta>0, chunks>0
#   NO-TEXT-DELTA   push before=CLEAN  head=BE       -> 0, text_delta==0
#   R1-INITIAL-PUSH push before=40x0   head=DEL      -> 183 (full history)
#   P2-PR-LANE      pr base=BE pr-head=SIDE head=MERGE -> 183 (R4 guards pass)
#
# Determinism: fixed identity + fixed dates -> byte-stable SHAs, asserted
# against the pinned values below. Any fixture edit changes SHAs and fails
# the assertion, forcing a conscious re-pin (edit PINNED_* too).
#
# Output: <dest>/origin (bare-ish origin repo), <dest>/ws (clone = wrapper
# workspace), <dest>/shas.env (ROOT/ADD/DEL/CLEAN/BE/SIDE/MERGE).
# =============================================================================
set -euo pipefail

DEST=${1:?usage: build_fixtures.sh <dest>}
DEST=$(cd "$(dirname "$DEST")" && pwd)/$(basename "$DEST")
rm -rf "$DEST"
mkdir -p "$DEST/origin"

# Pinned SHAs (deterministic; re-pin only with a fixture-change receipt).
PINNED_ROOT='ba8565de7c7d455400ecb4e2772f6fd5ccc12158'
PINNED_ADD='3527aa4de25d2a76d8b9910e688007d2dd94be56'
PINNED_DEL='6489751c18d615deafaa96b6f15e174c6b22dfbd'
PINNED_CLEAN='d449186eb53691fc98e33f1901832bce49540c25'
PINNED_BE='16179b174bc90d06959d759de5ccb13cfaa82f6a'
PINNED_SIDE='4e6a441d92194e4ece7895f31dabf9ef1ac6c88a'
PINNED_MERGE='ec8b6c744684b13dbdc03af0d0a489d1bb3afb73'

export GIT_AUTHOR_NAME='TH Controls' GIT_AUTHOR_EMAIL='th-controls@invalid'
export GIT_COMMITTER_NAME='TH Controls' GIT_COMMITTER_EMAIL='th-controls@invalid'
fixed_date() { # fixed_date <seconds>
  export GIT_AUTHOR_DATE="2026-01-01T00:00:${1}+00:00"
  export GIT_COMMITTER_DATE="2026-01-01T00:00:${1}+00:00"
}

git init -q -b main "$DEST/origin"
cd "$DEST/origin"

echo root >root.txt
fixed_date 00; git add -A; git commit -qm root
ROOT=$(git rev-parse HEAD)

printf 'TRUFFLEHOG-SYNTHETIC-CONTROL-MAINMARKER0000000001\n' >marker_main.txt
fixed_date 01; git add -A; git commit -qm add-marker
ADD=$(git rev-parse HEAD)

git rm -q marker_main.txt
fixed_date 02; git commit -qm delete-marker
DEL=$(git rev-parse HEAD)

echo 'benign clean text for the out-of-range control' >clean.txt
fixed_date 03; git add -A; git commit -qm clean-text
CLEAN=$(git rev-parse HEAD)

printf '\000\001\002\377' >blob.bin
: >empty.txt
fixed_date 04; git add -A; git commit -qm binary+empty
BE=$(git rev-parse HEAD)

git checkout -q -b side "$DEL"
printf 'TRUFFLEHOG-SYNTHETIC-CONTROL-PRLANEMARKER00000001\n' >marker_pr.txt
fixed_date 05; git add -A; git commit -qm side-marker
SIDE=$(git rev-parse HEAD)

git checkout -q main
fixed_date 06
git merge -q --no-ff --no-edit side >/dev/null
MERGE=$(git rev-parse HEAD)

# ---- determinism assertions (any fixture edit must re-pin consciously) ----
assert_pin() { [[ "$2" == "$3" ]] || { echo "FIXTURE-DRIFT: $1=$2 expected=$3" >&2; exit 1; }; }
assert_pin ROOT   "$ROOT"   "$PINNED_ROOT"
assert_pin ADD    "$ADD"    "$PINNED_ADD"
assert_pin DEL    "$DEL"    "$PINNED_DEL"
assert_pin CLEAN  "$CLEAN"  "$PINNED_CLEAN"
assert_pin BE     "$BE"     "$PINNED_BE"
assert_pin SIDE   "$SIDE"   "$PINNED_SIDE"
assert_pin MERGE  "$MERGE"  "$PINNED_MERGE"

# ---- wrapper workspace: EXACT checkout@v4 pull_request geometry ----------
# checkout@v4 on pull_request events checks out refs/remotes/pull/N/merge
# DETACHED with zero local branches (refs/heads is empty; only
# refs/remotes/origin/* exist). This exact shape is what breaks the pre-WO
# `--since-commit origin/main` invocation inside TruffleHog's internal
# re-clone: executeClone's refspec `+refs/*:refs/remotes/origin/*`
# double-prefixes the source's refs/remotes, and with no refs/heads nothing
# maps to refs/remotes/origin/main — hosted evidence job 138298213360
# ("unable to resolve ref: no base refs succeeded for base: origin/main").
# The BASELINE-RED lane asserts this defect on this exact workspace, and the
# wrapper lanes prove the fix (full-SHA hash resolution needs no refs) on
# the same geometry.
git clone -q "$DEST/origin" "$DEST/ws"
git -C "$DEST/ws" checkout -q --detach "$MERGE"
git -C "$DEST/ws" for-each-ref --format='%(refname)' refs/heads \
  | while read -r b; do git -C "$DEST/ws" update-ref -d "$b"; done

cat >"$DEST/shas.env" <<EOF
ROOT=$ROOT
ADD=$ADD
DEL=$DEL
CLEAN=$CLEAN
BE=$BE
SIDE=$SIDE
MERGE=$MERGE
BAD=00000000000000000000000000000000c0ffee00
EOF

echo "fixtures built at $DEST (deterministic; pinned SHAs asserted)"
