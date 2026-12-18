# Phase C Path A witness

Use this witness on a standard public Ubuntu 24.04 x64 GitHub-hosted runner only, once after independent review, Chair disposition, approved publication and workflow registration, exact Owner GO and final preflight. Maximum 20 minutes. Hard $0. Zero artifact/cache uploads. The candidate workflow offers only the witness lane.

## Reproduce the prepared inputs

Use `python3 -I derive_witness.py /path/to/pinned/package-lock.json /new/fixture`. The source is main at `5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc`, lockfile SHA-256 `298d00b544b26743d8010cb6e740f881dd223d3ac49a46f87d1d08daccf9e218`. Derivation follows dependency and optional edges by nearest installed ancestor, with relevant peer edges included. All installed archive bytes retain upstream SHA-512 pins. Exact expectations are 162 entries, 140 linux/x64/glibc entries and 22 platform exclusions. The reconstructed serialization has its own checksums. Treat those bytes as a successor to the unavailable Z packet. Independently compare normalized content and cases before approval.

## Runtime sequence

1. Verify the exact candidate SHA/ref, SKJNR as dispatch actor and triggering actor, first attempt, pinned manual workflow, runner label and actual standard runner, clean checkout and the pinned source manifest.
2. Verify the separate exact Owner GO comment and ensure the current run is the sole dispatch for the candidate SHA. Fetch only exact HTTPS sources with no redirects. Verify the portable Node v24.22.3 archive SHA-256 and bundled npm 11.19.1, reusing the earlier Phase C toolchain pin. This version pair differs from the Z witness proposal and requires the independent delta review.
3. W0 uses native npm cache add on verified local tarballs. Verify all 140 Linux lock entries at native cacache content locations. Keep cache external to the stage.
4. W1 uses a fresh stage in the same job. Run native `npm ci --offline --ignore-scripts --legacy-peer-deps` with the expected lock inputs and private npm config/home/cache. Require syscall-visible namespace separation, only loopback, IPv4/IPv6 prohibit routes, readonly checkout, dropped capabilities and no-new-privileges. Exclude lifecycle scripts. Verify the exact installed directory set, locked package names/versions, nested layout, contained links and 22 excluded entries absent.
5. W2 records a digest and file count for npm's actual installed file/link inventory. R1a changes the installed nested semver `index.js` and must fail a comparison to the same member of the original lock-SRI-verified archive. The byte check is scoped to this member. R1b separately corrupts the source archive in the cache and requires native cacache EINTEGRITY plus failed offline npm ci. R2 removes the nested write-file-atomic instance. R3 escapes stage via a bin symlink. R4 injects an extra package and an unexpected dot entry. R5 rejects bad cwd and leaked ambient canary. R6 adds an unlocked local dependency and requires npm's EUSAGE against the existing lock. Each installed-tree negative uses a disposable copy. Cache corruption runs last.
6. Emit fixed sanitized gate lines. Require success in all controls and the cleanup marker. The offline PID namespace scopes child teardown. Exit on failure, drift or inability to verify cleanup. No automatic retry, production changes, live SQL, merge or deployment.

## Full Phase C

Require a separately accepted full candidate and fresh run authorization after the witness receipt. The witness uses a smaller lock subset and does not authorize the full install. Keep the accepted strict Phase B evidence and actual-route T36h parent-red and green checks. Retain both repository versions of the migrations. Workload entrypoint pins, SQLFluff 3.0.0/pglast 8.6, the full installed inventory and custody of all reviewed overlay inputs belong in the separate full record. The workflow only admits the witness at this commit.
