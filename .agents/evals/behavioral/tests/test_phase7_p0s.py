"""
Phase-7 P0 tripwire suite (auditor-authored, adversarial round 7, 2026-09-03).

Falsifiability protocol (same as phases 4-6):
  - On a pristine feat/phase-6-compliance @ 425282d checkout: ALL tests FAIL.
  - With the corrected Phase-7 bundle applied: ALL tests PASS.

Covers every P0 of Phase 7 plus the NEW systemic findings this round:
  P-3   bulk import            (dedupe column, normalization, insert keys)
  P-4   arbiter stats          (compilability, RPC migration, consumer shape)
  O-2   cron monitoring        (wiring, health route, interval alignment)
  MK-3  llm usage events       (writer helper, wiring, generated column)
  NEW-S1 customers phone drift (backfill migration, corrected readers)
  HYG-1 migration hygiene      (unique numbers, no duplicate-content files)
  HYG-2 sentry installability  (fresh npm install must not hard-fail)

Comment-stripping discipline (Phase-5 lesson, kept): every grep-based
assertion strips comments BEFORE matching, so fix-explanation comments
can never satisfy a tripwire by accident.
"""

import re
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[4]  # .../vertical-apps


def strip_comments(src: str) -> str:
    """Remove // and /* */ comments and string-literal contents is overkill
    for tripwires; stripping line/block comments is the Phase-5-lesson
    minimum so code-under-test is what matches, not explanation prose."""
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    src = re.sub(r"^\s*//.*$", "", src, flags=re.M)
    src = re.sub(r"^\s*--.*$", "", src, flags=re.M)  # SQL comments
    src = re.sub(r"^\s*#.*$", "", src, flags=re.M)   # Python comments
    return src


def read(rel: str) -> str:
    p = REPO / rel
    return p.read_text(encoding="utf-8") if p.exists() else ""


def exists(rel: str) -> bool:
    return (REPO / rel).exists()


MIG_TREES = [
    "supabase/migrations",
    "apps/os-gateway/supabase/migrations",
]

# ---------------------------------------------------------------------------
# P-3: bulk import
# ---------------------------------------------------------------------------

class TestP3BulkImport:
    PATH = "apps/os-gateway/src/app/api/admin/customers/bulk/route.ts"

    def test_bulk_dedupe_queries_real_column(self):
        """The Phase-7 zip queried .in('phone', ...) — a column that is
        never populated (NEW-S1). The dedupe must hit phone_number."""
        code = strip_comments(read(self.PATH))
        assert code, f"{self.PATH} missing"
        assert ".in('phone_number'" in code, (
            "bulk import must dedupe against customers.phone_number "
            "(the populated, UNIQUE, indexed column)"
        )
        assert ".in('phone'," not in code, (
            "bulk import still dedupes against the never-populated "
            "vestigial customers.phone column — no-op dedupe (NEW-S1)"
        )

    def test_bulk_keeps_phone_normalization(self):
        """The zip DROPPED normalizePhone — format variants would slip past
        dedupe then fail the whole batch on the UNIQUE constraint."""
        code = strip_comments(read(self.PATH))
        assert "normalizePhone" in code, "bulk import must normalize phones"

    def test_bulk_inserts_real_columns(self):
        """The original inserted {name, phone, notes} — phantom columns; every
        bulk insert ever attempted failed. Keys must be full_name/phone_number."""
        code = strip_comments(read(self.PATH))
        assert "full_name:" in code and "phone_number:" in code, (
            "bulk insert must use real customers columns (full_name, phone_number)"
        )
        assert "notes:" not in code, (
            "bulk insert must not write customers.notes — no such column exists"
        )

    def test_bulk_keeps_intra_batch_dedupe(self):
        """The zip dropped in-batch duplicate detection."""
        code = strip_comments(read(self.PATH))
        assert "batchSeen" in code or "batchPhones.has" in code, (
            "bulk import must detect duplicates within one CSV batch"
        )

    def test_no_unbounded_customer_scan(self):
        """P-3 core: no full-table phone load. A phone select is legitimate
        ONLY when immediately bounded by an .in() batch filter."""
        code = strip_comments(read(self.PATH))
        assert ".select('phone')" not in code, "unbounded full-table phone load"
        # .select('phone_number') must be the bounded form:
        # .select('phone_number').in('phone_number', batchPhones)
        bounded = re.findall(r"\.select\('phone_number'\)\s*\.in\(", code)
        unbounded = re.findall(r"\.select\('phone_number'\)(?!\s*\.in\()", code)
        assert not unbounded, (
            f"{len(unbounded)} unbounded phone_number select(s) — "
            "the dedupe query must carry the .in() batch filter"
        )
        assert bounded, "expected at least one bounded phone_number select"


# ---------------------------------------------------------------------------
# NEW-S1: customers phone column drift
# ---------------------------------------------------------------------------

class TestNewS1CustomersPhoneDrift:
    def test_backfill_migration_exists(self):
        found = any(
            exists(f"{tree}/20260825000012_backfill_customers_phone.sql")
            for tree in MIG_TREES
        )
        assert found, "backfill migration 20260825000012 missing in both trees"

    def test_backfill_syncs_vestigial_column(self):
        found = False
        for tree in MIG_TREES:
            sql = read(f"{tree}/20260825000012_backfill_customers_phone.sql")
            assert sql, f"{tree}: backfill migration 20260825000012 missing"
            found = True
            body = strip_comments(sql)
            assert "SET phone = phone_number" in body, (
                f"{tree}: backfill UPDATE missing"
            )
            assert "trg_customers_phone_sync" in body, (
                f"{tree}: sync trigger missing"
            )
        assert found, "backfill migration missing in every tree"

    def test_orders_status_uses_session_bound_customer(self):
        route = strip_comments(read("apps/os-gateway/src/app/api/orders/status/route.ts"))
        account = strip_comments(read("apps/os-gateway/src/lib/security/customer-order-account.ts"))
        assert "requireCustomerSession(req, true)" in route
        assert "getCustomerOrderAccount(client, user.id)" in route
        assert ".eq('user_id', userId)" in account
        assert ".eq('customer_id', account.id)" in route
        assert "getSupabaseServerAdmin" not in route + account
        assert "phone_number" not in route + account

    def test_admin_customers_uses_real_columns(self):
        code = strip_comments(read("apps/os-gateway/src/app/api/admin/customers/route.ts"))
        assert code, "admin/customers route missing"
        assert "full_name" in code, "admin customers must use full_name (no name column)"
        assert ".eq('phone_number'" in code, "dupe check must use phone_number"
        # phantom insert keys must be gone
        assert not re.search(r"\.insert\(\{\s*name:", code), (
            "admin customers still inserts phantom `name` key"
        )


# ---------------------------------------------------------------------------
# P-4: arbiter stats
# ---------------------------------------------------------------------------

class TestP4ArbiterStats:
    ROUTE = "apps/os-gateway/src/app/api/admin/arbiter-stats/route.ts"

    def test_route_has_no_sql_comment_lines(self):
        """The Phase-7 file pasted SQL DDL as `--` comments inside the .ts
        file — 25+ tsc parse errors. A .ts route containing SQL comment
        syntax is un-compilable by definition."""
        src = read(self.ROUTE)
        assert src, f"{self.ROUTE} missing"
        for i, line in enumerate(src.splitlines(), 1):
            stripped = line.lstrip()
            assert not stripped.startswith("--"), (
                f"{self.ROUTE}:{i} starts with SQL comment syntax '--' — "
                "SQL DDL must live in a .sql migration, not a .ts file "
                "(this exact defect made the Phase-7 route un-compilable)"
            )

    def test_aggregate_rpc_migration_exists(self):
        found = any(
            exists(f"{tree}/20260825000011_arbiter_aggregate_rpcs.sql")
            for tree in MIG_TREES
        )
        assert found, (
            "the RPC DDL the route depends on must exist as a real migration "
            "(in the zip it lived only as comments inside the broken .ts file)"
        )

    def test_rpc_migration_defines_both_functions(self):
        found = False
        for tree in MIG_TREES:
            sql = read(f"{tree}/20260825000011_arbiter_aggregate_rpcs.sql")
            assert sql, f"{tree}: RPC migration 20260825000011 missing"
            found = True
            body = strip_comments(sql)
            assert "get_arbiter_confidence_trend" in body
            assert "get_arbiter_crop_distribution" in body
        assert found, "RPC migration missing in every tree"

    def test_safety_count_uses_head_true(self):
        code = strip_comments(read(self.ROUTE))
        assert code
        assert "head: true" in code, (
            "safety override count must use count+head:true (server-side "
            "count, zero rows transferred) instead of fetching all rows "
            "just to .length them"
        )

    def test_dashboard_consumes_aggregated_shape(self):
        page = read("apps/os-gateway/src/app/admin/arbiter-dashboard/page.tsx")
        assert page, "arbiter-dashboard page missing"
        body = strip_comments(page)
        assert "avg_confidence" in body, (
            "dashboard must handle the RPC aggregated trend shape "
            "{day, avg_confidence, count} — feeding it into the legacy "
            "consumer zeroes the trend chart and breaks the drift metric"
        )
        assert body.find("avg_confidence") < body.find('item.created_at'), (
            "aggregated branch should be checked before the legacy branch"
        )


# ---------------------------------------------------------------------------
# O-2: cron monitoring
# ---------------------------------------------------------------------------

class TestO2CronMonitoring:
    LIB = "apps/os-gateway/src/lib/cron-monitoring.ts"

    def test_lib_exists_and_compiles_shape(self):
        code = read(self.LIB)
        assert code, "cron-monitoring.ts missing"
        body = strip_comments(code)
        assert "export async function withCronMonitoring" in body
        assert "export async function checkCronHealth" in body

    def test_health_check_route_wired(self):
        route = read("apps/os-gateway/src/app/api/cron/health-check/route.ts")
        assert route, (
            "health-check meta-cron route missing — the zip shipped "
            "checkCronHealth with zero consumers (infra without integration)"
        )
        body = strip_comments(route)
        assert "withCronMonitoring" in body
        assert "checkCronHealth" in body

    def test_at_least_one_real_cron_wrapped(self):
        code = strip_comments(read("apps/os-gateway/src/app/api/cron/dlq-monitor/route.ts"))
        assert code
        assert "withCronMonitoring" in code, (
            "dlq-monitor must be wrapped — it returned apiSuccess (HTTP 200) "
            "on its own DB-error branch, the exact O-2 anti-pattern"
        )

    def test_intervals_align_with_vercel_json(self):
        """The zip's health table contradicted vercel.json for 6+ crons
        (e.g. dispute-sla assumed 1h, actually 6h) → constant false STALE
        alerts → alert fatigue. The lib must encode the REAL schedules."""
        import json
        lib = strip_comments(read(self.LIB))
        assert lib
        vj = read("apps/os-gateway/vercel.json")
        assert vj, "vercel.json missing"
        schedules = {}
        for c in json.loads(vj).get("crons", []):
            schedules[c["path"].split("/")[-1]] = c["schedule"]
        # dispute-sla runs 0 */6 — every 6 hours
        assert schedules.get("dispute-sla") == "0 */6 * * *"
        m = re.search(r"\{ name: 'dispute-sla', maxIntervalHours: (\d+) \}", lib)
        assert m and int(m.group(1)) == 6, (
            "dispute-sla expected interval must match its real 6h schedule"
        )
        m = re.search(r"\{ name: 'ledger-assert', maxIntervalHours: (\d+) \}", lib)
        assert m and int(m.group(1)) == 4, "ledger-assert is 4-hourly in vercel.json"
        m = re.search(r"\{ name: 'media-enforcer', maxIntervalHours: (\d+) \}", lib)
        assert m and int(m.group(1)) == 1, "media-enforcer is 30-minutely (≤1h)"

    def test_simulate_tick_monitored_and_dlq_registered(self):
        lib = strip_comments(read(self.LIB))
        assert "simulate-tick" in lib, (
            "simulate-tick runs every 5 minutes (highest-frequency cron) "
            "but was absent from the health list"
        )
        assert "dlq-monitor" in lib
        import json
        vj = json.loads(read("apps/os-gateway/vercel.json"))
        paths = [c["path"] for c in vj.get("crons", [])]
        assert "/api/cron/dlq-monitor" in paths, (
            "dlq-monitor was listed in the health table but never scheduled "
            "in vercel.json — a dead cron until registered"
        )
        assert "/api/cron/health-check" in paths, (
            "the health meta-cron itself must be scheduled"
        )

    def test_start_row_status_running(self):
        """The zip inserted status 'partial' at start while its own design
        comment says 'running' (which the 09 CHECK allows). A crash must
        leave a truthful 'running' tombstone, not a misleading 'partial'."""
        code = strip_comments(read(self.LIB))
        m = re.search(r"\.insert\(\{\s*cron_name: cronName,\s*status: '(\w+)'", code)
        assert m and m.group(1) == "running", (
            "cron start row must be inserted with status 'running'"
        )

    def test_cron_runs_migration_kept(self):
        found = any(
            exists(f"{tree}/20260825000009_cron_runs.sql") for tree in MIG_TREES
        )
        assert found, "cron_runs migration missing"
        checked = False
        for tree in MIG_TREES:
            sql = read(f"{tree}/20260825000009_cron_runs.sql")
            if not sql:
                continue
            checked = True
            body = strip_comments(sql)
            assert "'running'" in body, (
                "CHECK constraint must allow 'running' start rows"
            )
        assert checked, "cron_runs migration unreadable in every tree"


# ---------------------------------------------------------------------------
# MK-3: llm usage events
# ---------------------------------------------------------------------------

class TestMK3LlmUsage:
    def test_writer_helper_exists(self):
        code = read("apps/os-gateway/src/lib/observability/llm-usage.ts")
        assert code, (
            "llm-usage writer missing — the zip created the TABLE with zero "
            "writers: dashboard reads empty forever, cap trigger never fires "
            "(storage-without-writers, 6th recurrence)"
        )
        body = strip_comments(code)
        assert "export async function logLlmUsage" in body

    def test_writer_is_fail_open(self):
        code = strip_comments(read("apps/os-gateway/src/lib/observability/llm-usage.ts"))
        assert code
        assert "try {" in code and "console.warn" in code, (
            "telemetry must be fail-open (never break the measured AI call)"
        )

    def test_anthropic_client_instrumented(self):
        """directAnthropicFetch is the shared chokepoint for companion/chat
        and diagnose; its usage payload was discarded before."""
        code = strip_comments(
            read("apps/os-gateway/src/lib/ai/anthropic-client.ts")
        )
        assert code, "anthropic-client.ts missing"
        assert "logLlmUsage" in code, (
            "anthropic-client must record data.usage token counts"
        )
        assert "void logLlmUsage" in code or "await logLlmUsage" in code, (
            "usage logging must actually be invoked, not only imported"
        )

    def test_llm_usage_migration_has_generated_column(self):
        """dashboard reads tokens_used; the table must expose it as the
        input+output generated column (present in the GOOD 10 file, MISSING
        from the zip's duplicate short 09-and file — a dashboard breaker)."""
        found = False
        for tree in MIG_TREES:
            sql = read(f"{tree}/20260825000010_llm_usage_events.sql")
            assert sql, f"{tree}: llm_usage_events migration missing"
            found = True
            body = strip_comments(sql)
            assert "GENERATED ALWAYS AS (input_tokens + output_tokens)" in body, (
                f"{tree}: tokens_used generated column missing"
            )
        assert found, "llm_usage migration missing in every tree"

    def test_writer_does_not_write_generated_column(self):
        code = strip_comments(
            read("apps/os-gateway/src/lib/observability/llm-usage.ts")
        )
        assert code
        assert "tokens_used" not in code, (
            "inserting into a GENERATED ALWAYS column raises an error — "
            "the writer must let the DB compute tokens_used"
        )


# ---------------------------------------------------------------------------
# HYG-1: migration hygiene (the 09/09 collision)
# ---------------------------------------------------------------------------

class TestHyg1MigrationHygiene:
    def test_migration_numbers_unique_per_tree(self):
        """The zip shipped TWO files numbered 20260825000009 (cron_runs AND
        cron_runs_and_llm_usage). Lexical order runs cron_runs.sql first,
        then the duplicate's CREATE POLICY (no DROP IF EXISTS) errors →
        migration run aborts. Numbers must be unique per tree."""
        for tree in MIG_TREES:
            files = sorted((REPO / tree).glob("*.sql")) if (REPO / tree).exists() else []
            numbers = [f.name.split("_")[0] for f in files]
            dupes = {n for n in numbers if numbers.count(n) > 1}
            assert not dupes, f"{tree}: duplicate migration numbers {dupes}"

    def test_no_duplicate_content_migration(self):
        """The duplicate short file created llm_usage_events WITHOUT the
        tokens_used generated column — if it ran first, the dashboard
        breaks; if it ran second, its CREATE POLICY errors. It must not
        exist at all."""
        for tree in MIG_TREES:
            assert not (REPO / tree / "20260825000009_cron_runs_and_llm_usage.sql").exists(), (
                f"{tree}: the collision duplicate 20260825000009_cron_runs_and_llm_usage.sql "
                "must be dropped (its content is a strict subset of 09+10)"
            )


# ---------------------------------------------------------------------------
# HYG-2: sentry installability (pre-existing on main, blocks fresh installs)
# ---------------------------------------------------------------------------

class TestHyg2SentryInstallability:
    def test_sentry_react_version_satisfies_capacitor(self):
        """@sentry/capacitor@4.2.0's postinstall (check-siblings.js)
        hard-fails npm install unless @sentry/react is exactly 10.69.0.
        Pinned 10.60.0 → EVERY fresh npm install in JayeoneOS-Native aborts
        (verified empirically on both main and the phase-6 branch)."""
        pkg = read("apps/JayeoneOS-Native/package.json")
        assert pkg
        import json
        deps = json.loads(pkg).get("dependencies", {})
        react_ver = deps.get("@sentry/react", "")
        capacitor_ver = deps.get("@sentry/capacitor", "")
        assert capacitor_ver, "test expects @sentry/capacitor to be a dependency"
        assert react_ver == "10.69.0", (
            f"@sentry/react must be pinned to 10.69.0 to satisfy "
            f"@sentry/capacitor@4.2.0's postinstall check (found {react_ver})"
        )
