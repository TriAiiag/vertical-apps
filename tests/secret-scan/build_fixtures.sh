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
# OD1 D2/D3 controls (#103/7183229601) — append-only re-pin receipt: the
# ROOT..MERGE pins above are byte-identical to the pre-OD1 fixture; only the
# new evil-merge/clean-merge graph extends main after MERGE.
PINNED_EMPTYSIDE='7d0a844b7a865937c3a5c771b3af46a926966a7d'
PINNED_EVILM='d7a8dbc0dd03dcafc92697a61140003015da58d1'
PINNED_EVILB='84f8fb660aaca11c0a74e180587bd54cd37e7fda'
PINNED_EVDEL='b1481b2d1082a6f3a5a8ffa74f84be240c0d8fe5'
PINNED_BENIGNSIDE='937c1657f49485562b74d6b4c81fefe477613115'
PINNED_CLEANM='5ea87e39e08ddb6323e01d02f7329007989da0d9'
PINNED_BENEMPTYSIDE='0618063140663603589e7d337e86bf0e562ed47d'
PINNED_BENM='b6e4a52000f089c2e2ca8805437c362fca7e8303'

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

# ---- OD1 D2/D3 graph (#103/7183229601) — APPEND-ONLY after MERGE ----------
# The ROOT..MERGE pins above are untouched; the new controls hang off main
# AFTER the existing clean merge, so old lanes keep their exact semantics.
#   EMPTYSIDE  empty commit off MERGE (evil-merge side branch)
#   EVILM      evil merge: --no-ff --no-commit EMPTYSIDE, then a tracked-file
#              edit appending the merge-only synthetic marker — the F1
#              topology: per-commit numstat sees 0 text (merges are omitted
#              by `git log --numstat`), so the pre-OD1 wrapper skipped the
#              scan entirely (NO-TEXT-DELTA green-lie)
#   EVILB      benign text commit after EVILM — the pre-OD1 wrapper DOES
#              invoke trufflehog git here (text_delta=1) but the engine's
#              `git log --full-history --patch` (no -m/-c/--cc) never reads
#              merge-commit diffs: exit 0 CLEAN, chunks>0, marker invisible
#   EVDEL      removes the marker again — merge-then-delete (Case D): the
#              endpoint diff BASE..HEAD is empty of the marker, only the
#              extracted combined merge patch still carries it
#   BENIGNSIDE benign text commit off EVDEL
#   CLEANM     clean --no-ff merge of BENIGNSIDE — real merge, zero combined
#              diff hunks: the merge-patch scan must NOT be invoked
git checkout -q -b empty-side
fixed_date 07; git commit -q --allow-empty -m empty-side
EMPTYSIDE=$(git rev-parse HEAD)

git checkout -q main
git merge -q --no-ff --no-commit empty-side >/dev/null 2>&1
printf 'TRUFFLEHOG-SYNTHETIC-CONTROL-EVILMERGEMARKER00001\n' >>clean.txt
fixed_date 08; git add -A; git commit -qm evil-merge-inject
EVILM=$(git rev-parse HEAD)

echo 'benign post-merge text' >benign_post.txt
fixed_date 09; git add -A; git commit -qm benign-post-merge
EVILB=$(git rev-parse HEAD)

echo 'benign clean text for the out-of-range control' >clean.txt
fixed_date 10; git add -A; git commit -qm merge-then-delete-marker
EVDEL=$(git rev-parse HEAD)

git checkout -q -b benign-side
echo 'benign side text' >benign2.txt
fixed_date 11; git add -A; git commit -qm benign-side
BENIGNSIDE=$(git rev-parse HEAD)

git checkout -q main
fixed_date 12; git merge -q --no-ff --no-edit benign-side >/dev/null
CLEANM=$(git rev-parse HEAD)

#   BENEMPTYSIDE/BENM — benign-hunk merge: same evil-merge CONSTRUCTION but
#   the merge resolution appends BENIGN text (no marker). The merge-patch
#   scan must RUN (hunks exist) and come back CLEAN with chunks>0 — the D2
#   "every executed clean required scan must have valid positive chunks"
#   pin applied to the filesystem scan path.
git checkout -q -b benignempty-side
fixed_date 13; git commit -q --allow-empty -m benignempty-side
BENEMPTYSIDE=$(git rev-parse HEAD)

git checkout -q main
git merge -q --no-ff --no-commit benignempty-side >/dev/null 2>&1
echo 'benign merge resolution line' >>benign_post.txt
fixed_date 14; git add -A; git commit -qm benign-hunk-merge
BENM=$(git rev-parse HEAD)

# ---- determinism assertions (any fixture edit must re-pin consciously) ----
assert_pin EMPTYSIDE "$EMPTYSIDE" "$PINNED_EMPTYSIDE"
assert_pin EVILM     "$EVILM"     "$PINNED_EVILM"
assert_pin EVILB     "$EVILB"     "$PINNED_EVILB"
assert_pin EVDEL     "$EVDEL"     "$PINNED_EVDEL"
assert_pin BENIGNSIDE "$BENIGNSIDE" "$PINNED_BENIGNSIDE"
assert_pin CLEANM    "$CLEANM"     "$PINNED_CLEANM"
assert_pin BENEMPTYSIDE "$BENEMPTYSIDE" "$PINNED_BENEMPTYSIDE"
assert_pin BENM      "$BENM"       "$PINNED_BENM"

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
EMPTYSIDE=$EMPTYSIDE
EVILM=$EVILM
EVILB=$EVILB
EVDEL=$EVDEL
BENIGNSIDE=$BENIGNSIDE
CLEANM=$CLEANM
BENEMPTYSIDE=$BENEMPTYSIDE
BENM=$BENM
BAD=00000000000000000000000000000000c0ffee00
EOF

echo "fixtures built at $DEST (deterministic; pinned SHAs asserted)"
