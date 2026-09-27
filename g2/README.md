# G2 artifacts — 593-shot corpus coding pass

Instrument: `v0.3-rebuild-r62b+r63` (charter v0.5 field set + v0.4 adjudication bundle).

| File | What |
|---|---|
| `run-coded-r63.jsonl` | 593 per-shot rows: codes, raw DP flags, adjudicated DP, rule-cited adjudication log, attempts, timestamps |
| `run-input.json` | exact 593-shot manifest slice (721 = 66 dedup + 2 camera + 60 calibration + 593) |
| `regression-r63.json` | instrument regression receipt (re-derived deterministically from the checkpoint) |
| `reprovision-receipt.json` | corpus reprovision receipts (HF rev + parquet sha256 chain) |
| `readout-r63.md` | the full G2 read-out (ledger: #66 comment 5848653942) |
| `instrument/` | instrument, driver, read-out, regression-receipt code — build-phase code review objects |

Verification chain: corpus parquet sha256 = LFS oid `66ca1358...` (G1 pin, verified at
every reprovision); 721/721 extracted shots byte-verified vs the G1 MANIFEST; checkpoint
mirrored on `g2/checkpoint-sealed` (final head `80e286a2e8`) through resets #8-#10.
