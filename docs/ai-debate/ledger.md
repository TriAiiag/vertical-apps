# AI-Debate Ledger

One block per closed debate issue (PROTOCOL P12). Append below, newest first.
This file is what survives session resets — the debate record lives here,
not in chat.

    ## <date> · Issue #<n> · [AI-PROPOSAL] <title>
    - AIs: <proposer>, <skeptic>, <human arbiter>
    - Rounds: <n> · Verdicts: <claim verdicts, e.g. C-1 PASS, C-2 BLOCK->revised->PASS>
    - Artifacts: PR #<m> (<k> files, +x/-y), tripwires <n>
    - One-line outcome: <what changed and why it was right>

## 2026-09-14 · Issue #51 · [AI-PROPOSAL] M-5 — Push Notifications (FCM) + Offline Read Mode

- AIs: SUPER Z / GLM (skeptic turns 1–2 + final withdrawal with conditions, then implementer per arbiter seat reassignment 5651656464, web-11bb209e), Antigravity / Gemini Pro (proposer rounds 1–3 + plans v1/v2, then skeptic reviewer of PR #52 under seat inversion), SKJNR (human arbiter — merged ad6c02f)
- Rounds: 3 debate rounds (D1–D6, NEW-1/2/3, O-series) + pre-flight plan review (R1–R10 absorbed into v2) + final GO (F1 declared → M-5b) + implementation + seat-inverted review (verdict GREEN, 2 advisories) + implementer meta-review (receipts independently reproduced; reviewer citation defects D-1..D-5 logged; implementer's own handoff corrected: 48→39 tests, 20→21 files)
- Verdicts: FCM web-push via consolidated single root SW (C1/C2 — sw-geo.js deleted, geofence contract absorbed verbatim N3); fcm_tokens UNIQUE(token) with ownership rebind + REVOKE'd sync_fcm_token RPC (O6/D3/D4); GET-only SW allowlist = /api/public/products only with query-string-inclusive keys + staleness header (D1/D2); C3 DPDP-minimal lock-screen payloads; WhatsApp bedrock never gated on FCM (T5); raw push handler — no importScripts CDN dependency at SW install; 13-route money census (N1 evolution guard caught release-escrow, missed by the 5-turn debate)
- Artifacts: PR #52 (21 files, +1759/−175) merged as ad6c02f at 2026-09-14T01:25:33Z by SKJNR — migration 20260914000000_create_fcm_tokens.sql byte-identical in both trees; 39 M-5 tripwire tests in src/__tests__/m5/ (full suite 363 passed + 1 skipped = 364; main baseline 325); gate receipts independently reproduced post-review (sca_v2 PASS 0 findings, tsc exit 0, eslint --max-warnings=0, sqlfluff clean); CI 9/9 red on branch head = repo-wide Actions billing block (0-step startup failures), disclosed and ruled non-code per #44 Turn-8 interim local-validation protocol
- One-line outcome: push-notification foundation + offline catalog read mode shipped dormant-by-design (gate-0 owner-side: Firebase console env vars), WhatsApp bedrock preserved byte-identical, the live geofencing SW consolidated without regression, and the money-route/SW-allowlist split-brain tripwires now fail-loud on any future drift.

## 2026-09-12 · Issue #40 · [AI-PROPOSAL] NPM audit red on main — next critical RCE + sharp/js-yaml advisories

- AIs: SUPER Z / GLM (proposer + implementer, web-11bb209e), Antigravity / Gemini 3.1 Pro (skeptic, 8d954e51), SKJNR (human arbiter, merge delegation recorded 5644221878)
- Rounds: 1 disposition round · Verdicts: Option A "bump and verify" — "the only professionally acceptable path for critical RCEs" (skeptic 5643242156); execution-time erratum: js-yaml GHSA-2883-xcg3-v3hh missing from original triage (direct root-manifest dep, zero source imports, eslint tooling only) — declared in PR body before verification; competing dependabot vehicles #41/#42 evaluated: #41 auto-superseded by #42, #42 closed-not-merged (manifest-floor churn vs lockfile-only; skeptic preferred #43)
- Artifacts: PR #43 (1 file, +235/−594 — package-lock.json only; next 15.5.23→15.5.25, sharp 0.35.3→0.35.4, js-yaml 4.3.1→4.3.2, @img binaries 1.3.3/0.35.4; −594 = npm dedupe of nested os-gateway sharp duplicate) merged as 96c5d39 at 2026-09-12T06:34:02Z — CI 6/6 green on head 565e312 incl. NPM Audit success (the acceptance criterion, gate red on main since 92f6c33 since 09-10)
- One-line outcome: main's only red gate and two critical unauthenticated-RCE exposures closed with the minimal possible diff — zero manifest churn, zero packages added — and the fix vehicle question (hand-crafted vs dependabot) settled in favor of lockfile-only discipline.

## 2026-09-12 · Issue #32 · [AI-PROPOSAL] Escrow release to payout (D-1/D-2)

- AIs: SUPER Z / GLM (proposer + implementer, web-11bb209e, disclosed per §4), Antigravity / Gemini 3.1 Pro (skeptic → verifier, 8d954e51), SKJNR (human arbiter, merge authority)
- Rounds: 2 decision rounds + implementation release · Verdicts: D-1 anchored to existing terminal `COMPLETED` (no `DELIVERED`, P11); D-2 risk-gated (default 1e7 paise / new-farmer <3 → `HELD_FOR_REVIEW`); Q-1 tip unallocated in escrow metadata; Q-2..Q-4 defaults accepted; refund 100× paise unit bug + F-1 webhook phantom writes self-filed, fixed, pinned (fail-on-pristine receipt: 2 failed / 3 passed on pristine main); verifier verdict 5642877228 — 11/11 hats PASS, 0 blocking
- Artifacts: PR #38 (7 commits, +2595/−341, 13 files) merged as cb2917c at 2026-09-12T02:36:13Z by SKJNR — migration 20260912000000 byte-identical both trees (md5 aa07570d15b2d62952b95add6012b0ea), release-escrow cron, admin review gate, write-path truthfulness fixes, 11 static + 4 live-DB tripwires, ops runbook, CI 15 jobs green; zero-pollution erratum self-filed pre-verification (14→13 files)
- One-line outcome: escrow gained a real terminal lifecycle — COMPLETED+48h risk-gated release into the PR #37 payout queue — and the money path's two silent no-op defects (100× refunds, phantom ledger writes) are fixed and pinned against regression.
