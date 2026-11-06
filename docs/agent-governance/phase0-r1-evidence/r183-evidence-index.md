# Phase-0 Correction Round r1 — Evidence Index (2026-11-06)

All artifacts in this directory, SHA-256 verified at commit time. Generators are re-runnable (read-only against production: catalog/aggregate probes via the pre-disclosed `chair_probe_v1` channel; clone tests run on a disposable local PostgreSQL 16.2 via pgserver — never against production).

| Artifact | SHA-256 (first 16) | Role |
|---|---|---|
| `SHADOW-M1-report.md` | `83089273499ad477…` | adversarial shadow report (with chair adjudication appendix) |
| `SHADOW-P1-report.md` | `ee243ceea36b471d…` | adversarial shadow report (with chair adjudication appendix) |
| `results.json` | `2ec64b08690e11f0…` | clone test outputs (PAY-N19 S1/S2/S3 + F-14 + anon boundary) |
| `f02_census.json` | `2a6454138fc6ed9a…` | live farmers PII occupancy census (aggregate-only; generator r183_f02_census.py) |
| `f02_census2.json` | `d079ba9d0ab127fb…` | live farmers lat/lng/name census (aggregate-only; inline variant of the same generator) |
| `policy_grant_census.json` | `97fc1bb4dc5c58c7…` | full public-schema pg_policies + anon/authenticated grant dump (re-derives the lost Phase-0 p29) |
| `settle_fn.sql` | `0a98a9b32649e4b5…` | verbatim extract of pr142:20261104000002 (settle_payout_tcs + claim + quarantine) |
| `checkout_fn.sql` | `c6f69bcf98fe07e3…` | verbatim extract of main:20261021200000 (process_checkout + grants) |
| `r183_clone_tests.py` | `e2cd8d507a3326f4…` | clone test harness (extracts verbatim function bodies; S3 fix variant isolated to FOR SHARE) |
| `r183_f02_census.py` | `58ad97ede5b13f7d…` | census generator (probe channel, service-role, SELECT-only) |
| `r183_policy_grant_census.py` | `42390eaceb4c4c88…` | policy/grant census generator (probe channel) |

Execution record: chair session (GLM) + 2 real subagent runs (runtime-reported glm-5.3; cross-family request not honored — disclosed). Clone: PostgreSQL 16.2 (pgserver), data dir disposable under the audit sandbox. Live probes: 3 calls, all catalog/aggregate, zero row values, zero writes. No production mutations of any kind this round.
