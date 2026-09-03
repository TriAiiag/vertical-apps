# Evidence Transcripts — Round 4 (2026-09-03)

Environment: fresh detached worktree at `476ef6f` (implementer's patch tip), node v24.19.0,
npm 11.17.0, Python 3.12 / pytest 9.0.2. Commands run by the auditor; outputs verbatim
(elided only where marked `…`).

## E-1 — DEP-1 reproduction: scripts-enabled install

```
$ npm install            # no --ignore-scripts
…
npm warn allow-scripts   esbuild@0.28.2 (postinstall: node install.js)   [pending-approval list]
EXIT_CODE=0

$ node node_modules/@sentry/capacitor/scripts/check-siblings.js
CHECK_EXIT=0
```

## E-2 — Sentry topology (R4-1)

```
$ npm ls @sentry/react @sentry/capacitor --workspace apps/JayeoneOS-Native
  ├─┬ @sentry/capacitor@4.3.0
  │ └── @sentry/react@10.56.0 invalid: "10.69.0" from node_modules/@sentry/capacitor
  └── @sentry/react@10.69.0
npm error code ELSPROBLEMS

physical layout:
  node_modules/@sentry/react      -> 10.56.0     (root, for os-gateway @sentry/nextjs)
  node_modules/@sentry/capacitor  -> 4.3.0       (root)
  apps/node_modules/@sentry/react -> 10.69.0     (native app resolution)

resolution (require.resolve with paths):
  app -> @sentry/react : apps/node_modules/@sentry/react/build/cjs/index.js
  app -> @sentry/core  : apps/node_modules/@sentry/core/build/cjs/index.js
  cap -> @sentry/core  : node_modules/@sentry/capacitor/node_modules/@sentry/core/... (NESTED copy)
  rg -l "@sentry/react" node_modules/@sentry/capacitor/esm/  →  (no hits: pure peer)
```
Assessment: same version everywhere the app touches; Sentry core hub state is global-carrier
based; capacitor uses the documented two-init pattern `Sentry.init(opts, SentryReact.init)` →
runtime risk LOW; hygiene wart registered as R4-1.

## E-3 — Real typecheck counts (after `npm run build -w apps/shared-logic`, exit 0)

```
$ for app in JayeoneOS-Native os-gateway JayeoneOS-Customer triaiiag-web; do
    (cd apps/$app && npx tsc -b --noEmit > /tmp/tsc-$app.txt 2>&1); …
JayeoneOS-Native:    exit=2 errors=5
os-gateway:          exit=0 errors=0
JayeoneOS-Customer:  exit=1 errors=12
triaiiag-web:        exit=0 errors=0

native errors (full):
  src/LiveCameraFeed.tsx(205,14): TS2739  (ListingPortalProps: listingUnit, setListingUnit)
  src/components/screens/GoLiveScreen.tsx(151,17): TS2820  ('"Base64"' vs CameraResultType)
  src/components/screens/GoLiveScreen.tsx(152,17): TS2322  ('"CAMERA"' vs CameraSource)
  src/hooks/useCaptureFlow.ts(15,17): TS1294  (erasableSyntaxOnly)
  src/lib/utils.ts(7,25): TS2307  (tailwind-merge — R4-2, declared nowhere)
```

## E-4 — Evals reproduction

```
$ python3 -m pytest .agents/evals/behavioral/tests/ -q
92 passed, 27 skipped in 1.01s          # after npm ci: 92 passed, 27 skipped in 2.01s
```

## E-5 — npm ci + the framer-motion anomaly (R4-3)

```
$ npm ci
…
NPM_CI_EXIT=0

$ ls apps/JayeoneOS-Customer/node_modules/     →  (.tmp only)
$ npm ls framer-motion                          →  jayeone-os@ … └── (empty)
lockfile entry EXISTS: apps/JayeoneOS-Customer/node_modules/framer-motion -> 12.40.0
physical: absent at root, apps/, and Customer scopes (checked after install AND ci)
$ git diff package-lock.json | wc -l            →  534 (dev/devOptional churn, R4-5)
```

## E-6 — CI vacuity demo (R4-4; true-main simulation in the same worktree)

```
# simulate be5de5d native tree, hook file removed (absent from be5de5d), tsbuildinfo reset
$ cd apps/JayeoneOS-Native
$ npx tsc --noEmit        ; echo $?        # the command CI runs today
OLD_EXIT=0                                 # GREEN LIE — checks nothing

$ npx tsc -b --noEmit      ; echo $?       # the corrected command
NEW_EXIT=2
  src/components/screens/GoLiveScreen.tsx(6,39): error TS2307:
    Cannot find module '../../hooks/useAuthenticatedFetch' …   ← the REG-1 break
  (+ the 5 pre-existing native errors)
```

## E-7 — Canary: os-gateway check is real (not a new vacuity)

```
$ echo "const __audit_canary: number = 'not-a-number';" >> [file under src include scope]
$ npx tsc -b --noEmit
  error TS2322: Type 'string' is not assignable to type 'number'.
```

## E-8 — M-5 patch integrity

```
$ git show origin/fix/phase-6-premerge-patches:apps/.../network_security_config.xml \
    | python3 -c "import sys,xml.etree.ElementTree as ET; ET.fromstring(sys.stdin.read())"
XML VALID
# 4 pin-set elements removed; domain-configs retained (cleartext denied, system CAs)
```

## E-9 — Static audit of the 6 commits

```
$ git diff --name-status 425282d origin/fix/phase-6-premerge-patches
 M .agents/CODEBASE_INVENTORY.md
 M .agents/evals/behavioral/tests/test_phase4_security.py
 A .gitattributes
 M .gitignore
 M apps/JayeoneOS-Native/android/.../network_security_config.xml
 M apps/JayeoneOS-Native/package.json
 D apps/triaiiag-web/tsconfig.tsbuildinfo
 M package-lock.json
```
