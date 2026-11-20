# Behavioral Eval Framework (Cleaned) — README + Honest Tracker

## What this is

A runtime-verification layer for Jayeon OS that **runs code** instead of
pattern-matching files. Cleaned from an external submission whose tests
included fabricated assertions and false positives; see
`REVIEW-NOTES.md` for the full audit trail.

**Design law (from the repo's own Phase-10 rule):** every test must be
proven to **FAIL on unpatched code and PASS on patched code** before it
may gate CI. Tests that cannot fail are conclusions, not tests.

## Layout

```
.agents/evals/
├── jayeon_evals_behavioral.py         adapter (3-state verdicts)
├── requirements-behavioral.txt
└── behavioral/
    ├── conftest.py                    JAYEON_DATABASE_URL / testcontainers
    └── tests/
        ├── test_S1_admin_backdoor.py      admin backdoor removed        [VERIFIED FIXED]
        ├── test_C2_negative_quantity.py   stock-inflation exploit       [VERIFIED FIXED]
        ├── test_O7_webhook_fail_open.py   webhook 503 vs 200 semantics  [VERIFIED FIXED]
        ├── test_L6_tcs_calculation.py     TCS/FY/turnover compliance    [VERIFIED FIXED]
        ├── test_M4_bearer_token.py        Bearer wiring                 [VERIFIED FIXED]
        │                                  (M-2 storage = OPEN FINDING, marker `open_finding`)
        ├── test_I18N_1_initialization.py  i18n Telugu wiring            [VERIFIED FIXED]
        └── test_DRIFT_checkout_contract.py app<->schema contract drift  [THE REAL P0s]
```

## Honest status tracker (as of commit 6ecc999 + fix migration 20260824)

| ID | Claim audited | Verdict | Evidence |
|---|---|---|---|
| S-1 | "admin backdoor" | VERIFIED FIXED on main | bcrypt env hash, fail-closed, `admin:${Date.now()}` cookie |
| C-2 | "negative qty inflates stock" | VERIFIED FIXED on main | guard in init + final RPC |
| O-7 | "200 on DB errors" | VERIFIED FIXED on main | PGRST116 split; 503 + DLQ |
| L-6 | "payouts table missing; FY wrong" | VERIFIED FIXED on main | migration 20260823 exists; FY ternary correct; turnover updated |
| M-4 | "Bearer never sent" | VERIFIED FIXED on main | `Authorization: Bearer` at all cited lines |
| I18N-1 | i18n | VERIFIED on main | import + useTranslation present |
| S-3 | "cookie format mismatch" | REFUTED (was fixed) | sign & verify both `admin:${ts}` |
| S-5 / A-1 / A-2 | onboard phone / host allowlist / audit table | REFUTED (fixed) | present in source + migrations |
| M-2 | plaintext localStorage token | **OPEN FINDING** (never claimed closed) | `open_finding` marker; excluded from CI by default |
| DRIFT-1 | process_checkout signature drift | **REAL P0 — FIXED by 20260824000000** | OrderPersister 13 params vs consolidated 11 |
| DRIFT-2 | checkout_idempotency column drift | **REAL P0 — FIXED by 20260824000000** | `response` vs `response_body` |
| DRIFT-3 | phantom columns in consolidated RPC | **REAL P0 — FIXED by 20260824000000** | customers.name/phone, order_items.unit_price/created_at |

## Usage

```bash
python3 -m pip install -r .agents/evals/requirements-behavioral.txt

# Diagnose without services (database-dependent cases cannot pass the gate)
JAYEON_SKIP_DB=1 JAYEON_SKIP_SERVER=1 \
  python3 .agents/evals/jayeon_evals_behavioral.py

# With a real Postgres (Docker optional):
docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=eval postgres:15
JAYEON_DATABASE_URL=postgres://postgres:eval@localhost:5432/postgres \
  python3 .agents/evals/jayeon_evals_behavioral.py

# Single P0:
pytest .agents/evals/behavioral/tests/test_DRIFT_checkout_contract.py -v

# Include the known-open M-2 finding:
JAYEON_INCLUDE_OPEN_FINDINGS=1 python3 .agents/evals/jayeon_evals_behavioral.py
```

## Verdict semantics (honesty contract)

- **PASS** — every selected case passed. The raw score counts only these groups.
- **FAIL** — pytest reported a case failure, an error, or a collection problem.
- **NOT-RUN** — selected-case evidence is incomplete or a case skipped. The
  case report includes the reason. Missing reports and empty selections fail
  the gate.
- The automatic CI profile sets `JAYEON_SKIP_SERVER=1`. Only the listed HTTP
  cases in `pytest_behavioral_report.py` are optional. The profile may accept
  a group when all required cases pass and excluded HTTP cases stay skipped
  in the raw results. Database cases remain required.
- **open_finding** — a known issue deselected with `-m "not open_finding"` by
  default and reported separately from skips. Select with
  `JAYEON_INCLUDE_OPEN_FINDINGS=1`.

Use `--report <path>` to write case-level JSON. The automatic workflow uploads
this report as an Actions artifact even when the behavioral gate fails.

## Integration

Add to `jayeon_evals.py`'s eval list:

```python
try:
    from jayeon_evals_behavioral import run_behavioral_eval
    BEHAVIORAL_AVAILABLE = True
except ImportError:
    BEHAVIORAL_AVAILABLE = False

# inside run_all_evals():
*([lambda: run_behavioral_eval(k) for k in (
    "S1_admin_backdoor", "C2_negative_quantity", "O7_webhook_fail_open",
    "L6_tcs_calculation", "M4_bearer_token", "I18N_1_initialization",
    "DRIFT_checkout_contract")] if BEHAVIORAL_AVAILABLE else [])
```
