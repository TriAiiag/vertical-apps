"""
Behavioral Eval Framework — pytest fixtures (CLEANED).

Changes from the original submission (see git history / REVIEW-NOTES.md):
- Repo root auto-detected from this file's location (no hardcoded paths).
- `real_postgres` now supports JAYEON_DATABASE_URL (any existing Postgres,
  e.g. `docker run -e POSTGRES_PASSWORD=... postgres:15` or `supabase start`)
  in addition to testcontainers. Docker is NOT required.
- Migration application failures are RECORDED and exposed (never silently
  swallowed). Tests can assert against `migration_failures`.
- `api_client` no longer pretends a raw Postgres URL can back supabase-js.
  It requires JAYEON_API_BASE_URL (an already-running gateway). Without it,
  server tests skip — honestly.
- Migrations default to the CANONICAL root supabase/migrations tree
  (override with JAYEON_MIGRATIONS_DIR).

Fixtures
--------
- repo_root, gateway_dir, migrations_dir, native_app_dir (session)
- real_postgres (session): connection URL, all migrations applied
- migration_failures (session): list of (file, statement, error) recorded
  while applying migrations — for honest diagnostics
- api_client (session): httpx client against JAYEON_API_BASE_URL

Env
---
- JAYEON_REPO_ROOT         override repo root
- JAYEON_MIGRATIONS_DIR    override migrations dir (default: root supabase/migrations)
- JAYEON_DATABASE_URL      existing Postgres URL (skips testcontainers)
- JAYEON_SKIP_DB=1         skip DB tests
- JAYEON_API_BASE_URL      running gateway base URL (enables HTTP tests)
- JAYEON_SKIP_SERVER=1     skip HTTP tests
"""
from __future__ import annotations

import os
import re
import time
from pathlib import Path
from typing import Iterator, List, Tuple

import pytest

# --------------------------------------------------------------------- #
# Paths — auto-detected, overridable
# --------------------------------------------------------------------- #

REPO_ROOT = Path(
    os.environ.get("JAYEON_REPO_ROOT",
                   Path(__file__).resolve().parents[3])
).resolve()

GATEWAY_DIR = REPO_ROOT / "apps" / "os-gateway"
MIGRATIONS_DIR = Path(
    os.environ.get("JAYEON_MIGRATIONS_DIR", REPO_ROOT / "supabase" / "migrations")
).resolve()
NATIVE_APP_DIR = REPO_ROOT / "apps" / "JayeoneOS-Native"

# --------------------------------------------------------------------- #
# Shared test secrets (NOT for production)
# --------------------------------------------------------------------- #

DEFAULT_ADMIN_PASSWORD = "jayeon-eval-admin-password-2026"


# --------------------------------------------------------------------- #
# Path fixtures
# --------------------------------------------------------------------- #

@pytest.fixture(scope="session")
def repo_root() -> Path:
    assert REPO_ROOT.is_dir(), f"Repo root not found: {REPO_ROOT}"
    return REPO_ROOT


@pytest.fixture(scope="session")
def gateway_dir(repo_root: Path) -> Path:
    assert GATEWAY_DIR.is_dir(), f"Gateway dir not found: {GATEWAY_DIR}"
    return GATEWAY_DIR


@pytest.fixture(scope="session")
def migrations_dir(repo_root: Path) -> Path:
    assert MIGRATIONS_DIR.is_dir(), f"Migrations dir not found: {MIGRATIONS_DIR}"
    return MIGRATIONS_DIR


@pytest.fixture(scope="session")
def native_app_dir(repo_root: Path) -> Path:
    assert NATIVE_APP_DIR.is_dir(), f"Native app dir not found: {NATIVE_APP_DIR}"
    return NATIVE_APP_DIR


# --------------------------------------------------------------------- #
# Credential fixtures
# --------------------------------------------------------------------- #

@pytest.fixture(scope="session")
def admin_password() -> str:
    return DEFAULT_ADMIN_PASSWORD


@pytest.fixture(scope="session")
def admin_password_hash(admin_password: str) -> str:
    try:
        import bcrypt
    except ImportError:
        pytest.skip("bcrypt not installed; cannot compute admin password hash")
    return bcrypt.hashpw(
        admin_password.encode("utf-8"), bcrypt.gensalt(rounds=8)
    ).decode("utf-8")


@pytest.fixture(scope="session")
def cron_secret() -> str:
    return "jayeon-eval-cron-secret"


@pytest.fixture(scope="session")
def webhook_secret() -> str:
    return "jayeon-eval-webhook-secret"


@pytest.fixture(scope="session")
def admin_session_secret() -> str:
    return "jayeon-eval-admin-session-secret"


# --------------------------------------------------------------------- #
# SQL splitting (dollar-quote aware)
# --------------------------------------------------------------------- #

def _split_sql(sql: str) -> List[str]:
    """Split SQL on `;` respecting $$ dollar-quotes, 'string literals',
    "quoted identifiers", and -- line comments.

    The old version split on any `;` outside $$ — including `;` inside
    -- comments. Comment blocks containing `;` (most statutory/audit
    comments do) were fragmented across chunk boundaries, leaving real SQL
    stranded inside chunks that BEGIN with mid-comment text: the old
    consumer silently dropped those chunks (`startswith('--')`), hollowing
    out the schema chain on vanilla Postgres. Comment/string awareness
    removes the entire failure class; chunk boundaries now land only on
    true statement terminators.
    """
    statements: List[str] = []
    buf: List[str] = []
    in_dollar = False
    dollar_tag: str | None = None
    in_line_comment = False
    in_string = False
    in_ident = False
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        nxt = sql[i + 1] if i + 1 < n else ""

        if in_line_comment:
            if ch == "\n":
                in_line_comment = False
            buf.append(ch)
            i += 1
            continue

        if (not in_dollar and not in_string and not in_ident
                and ch == "-" and nxt == "-"):
            in_line_comment = True
            buf.append(ch)
            i += 1
            continue

        if not in_dollar and not in_string and not in_ident and ch == "'":
            in_string = True
            buf.append(ch)
            i += 1
            continue
        if in_string:
            if ch == "'":
                if nxt == "'":  # escaped '' inside a string literal
                    buf.append(ch)
                    buf.append(nxt)
                    i += 2
                    continue
                in_string = False
            buf.append(ch)
            i += 1
            continue

        if not in_dollar and not in_string and not in_ident and ch == '"':
            in_ident = True
            buf.append(ch)
            i += 1
            continue
        if in_ident:
            if ch == '"':
                in_ident = False
            buf.append(ch)
            i += 1
            continue

        if not in_string and not in_ident and ch == "$":
            m = re.match(r"\$[A-Za-z_0-9]*\$", sql[i:])
            if m:
                tag = m.group(0)
                buf.append(tag)
                if not in_dollar:
                    in_dollar = True
                    dollar_tag = tag
                elif tag == dollar_tag:
                    in_dollar = False
                    dollar_tag = None
                i += len(tag)
                continue

        if not in_dollar and ch == ";":
            buf.append(ch)
            statements.append("".join(buf))
            buf = []
            i += 1
            continue

        buf.append(ch)
        i += 1

    tail = "".join(buf).strip()
    if tail:
        statements.append(tail)
    return statements


# --------------------------------------------------------------------- #
# real_postgres — JAYEON_DATABASE_URL or testcontainers
# --------------------------------------------------------------------- #

@pytest.fixture(scope="session")
def real_postgres(migrations_dir: Path) -> Iterator[str]:
    """Yield a psycopg2 URL to a Postgres with all migrations applied.

    Order of preference:
    1. JAYEON_DATABASE_URL (existing server; migrations applied in-place)
    2. testcontainers PostgresContainer (if installed and Docker is up)

    Migration failures are recorded (not raised) because some migrations
    require extensions unavailable on vanilla Postgres (postgis, vector).
    The failure list is exposed via the `migration_failures` fixture so
    tests can reason about what actually applied.
    """
    if os.environ.get("JAYEON_SKIP_DB") == "1":
        pytest.skip("JAYEON_SKIP_DB=1: real_postgres disabled by env")

    try:
        import psycopg2  # noqa: F401
    except ImportError:
        pytest.skip("psycopg2 not installed; pip install psycopg2-binary")

    url = os.environ.get("JAYEON_DATABASE_URL")
    container = None

    if not url:
        try:
            from testcontainers.postgres import PostgresContainer
            container = PostgresContainer("postgres:15")
            container.start()
            url = container.get_connection_url()
        except Exception as e:  # Docker missing, testcontainers missing
            pytest.skip(
                "No JAYEON_DATABASE_URL set and testcontainers/Docker "
                f"unavailable ({e.__class__.__name__}). Set "
                "JAYEON_DATABASE_URL=postgres://... to run DB tests."
            )

    import psycopg2

    # psycopg2 does not adapt Python uuid.UUID objects to Postgres UUID
    # columns without an explicit typecaster. Tests seeded before the
    # harness could actually connect (see the connect() fix above) never
    # exercised this path. register_uuid() installs the adapter for ALL
    # connections made after this point in the process.
    from psycopg2.extras import register_uuid as _register_uuid
    _register_uuid()

    conn = None
    last_err: Exception | None = None
    for _ in range(60):
        try:
            # psycopg2 does not accept `autocommit` as a connect() kwarg —
            # it would be folded into the DSN and rejected as an invalid
            # connection option ("Postgres never became reachable" after 60
            # retries). Set the attribute after connecting instead. (Latent
            # bug surfaced by test_async_payout_queue, which is the first
            # suite to exercise this fixture against a live DB.)
            conn = psycopg2.connect(url)
            conn.autocommit = True
            break
        except Exception as e:
            last_err = e
            time.sleep(0.5)
    if conn is None:
        pytest.skip(f"Postgres never became reachable: {last_err}")

    cur = conn.cursor()

    # ── Supabase platform scaffolding ──────────────────────────────────────
    # Migrations assume a Supabase-managed database: the `auth` schema with
    # auth.uid()/auth.role()/auth.jwt() claim readers, and the anon /
    # authenticated / service_role roles. Vanilla Postgres (CI service
    # container, local installs) has none of these, so without provisioning
    # ~40 of ~50 migrations fail on `schema "auth" does not exist` /
    # `role "anon" does not exist` and every dependent table (farmers,
    # payouts, orders, …) silently never gets created — DB tests then either
    # skip or fail against a hollow schema. Provisioning here is idempotent
    # and mirrors the minimum surface Supabase itself provides.
    #
    # The claim readers are request.jwt.claims-aware — the same contract
    # Supabase's PostgREST provides — so tests can impersonate users via
    # set_config('request.jwt.claims', '{"sub": …}', true) without any
    # test-local auth.uid() override.
    for scaffold_sql in (
        "CREATE SCHEMA IF NOT EXISTS auth",
        "CREATE TABLE IF NOT EXISTS auth.users ("
        " id UUID PRIMARY KEY DEFAULT gen_random_uuid(),"
        " email TEXT,"
        " phone TEXT,"
        " raw_app_meta_data JSONB DEFAULT '{}'::jsonb,"
        " raw_user_meta_data JSONB DEFAULT '{}'::jsonb,"
        " created_at TIMESTAMPTZ DEFAULT NOW())",
        "CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID "
        "LANGUAGE sql STABLE AS $$ "
        "SELECT (current_setting('request.jwt.claims', true)::jsonb "
        "->> 'sub')::uuid $$",
        "CREATE OR REPLACE FUNCTION auth.role() RETURNS TEXT "
        "LANGUAGE sql STABLE AS $$ "
        "SELECT current_setting('request.jwt.claims', true)::jsonb "
        "->> 'role' $$",
        "CREATE OR REPLACE FUNCTION auth.jwt() RETURNS JSONB "
        "LANGUAGE sql STABLE AS $$ "
        "SELECT current_setting('request.jwt.claims', true)::jsonb $$",
        "DO $$ BEGIN"
        " IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon')"
        " THEN CREATE ROLE anon NOLOGIN; END IF;"
        " IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated')"
        " THEN CREATE ROLE authenticated NOLOGIN; END IF;"
        " IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role')"
        " THEN CREATE ROLE service_role NOLOGIN; END IF;"
        "END $$",
    ):
        try:
            cur.execute(scaffold_sql)
        except Exception as e:  # non-fatal: record and continue
            _MIGRATION_FAILURES.append(
                ("(scaffold)", scaffold_sql[:60], str(e)[:120]))

    failures: List[Tuple[str, str, str]] = []
    migrations = sorted(migrations_dir.glob("*.sql"))
    assert migrations, f"No migrations found in {migrations_dir}"

    for migration in migrations:
        sql = migration.read_text(encoding="utf-8", errors="replace")
        for stmt in _split_sql(sql):
            s = stmt.strip()
            if not s:
                continue
            # A chunk whose content is ONLY -- comments carries no SQL.
            # Chunks with a comment HEADER followed by real SQL must be
            # EXECUTED, not skipped: Postgres parses leading -- lines as
            # comments. The old `s.startswith("--")` guard dropped every
            # statement that shared its chunk with a leading comment
            # (function bodies, CREATE TABLEs in commented migrations) —
            # silently hollowing out the schema chain on vanilla Postgres.
            if not re.sub(r"--[^\n]*", "", s).strip():
                continue
            try:
                cur.execute(s)
            except Exception as e:
                failures.append((migration.name, s[:120], str(e)[:200]))
                conn.rollback()

    # Store for the migration_failures fixture (session-scoped dict).
    _MIGRATION_FAILURES.extend(failures)
    print(f"[real_postgres] Applied {len(migrations)} migrations; "
          f"{len(failures)} statement failures recorded")

    cur.close()
    conn.close()

    try:
        yield url
    finally:
        if container is not None:
            container.stop()


_MIGRATION_FAILURES: List[Tuple[str, str, str]] = []


@pytest.fixture(scope="session")
def migration_failures(real_postgres: str) -> List[Tuple[str, str, str]]:
    """Statements that failed while applying migrations (file, stmt, error)."""
    return list(_MIGRATION_FAILURES)


# --------------------------------------------------------------------- #
# api_client — a REAL running gateway, or skip honestly
# --------------------------------------------------------------------- #

@pytest.fixture(scope="session")
def api_client(real_postgres: str) -> Iterator["httpx.Client"]:
    """httpx client against an already-running gateway.

    NOTE: supabase-js speaks PostgREST, not raw Postgres — a raw
    JAYEON_DATABASE_URL cannot back the Next.js app. Point
    JAYEON_API_BASE_URL at a running `npm run dev` / `supabase start`
    stack (with matching env) to enable HTTP tests.
    """
    import httpx

    if os.environ.get("JAYEON_SKIP_SERVER") == "1":
        pytest.skip("JAYEON_SKIP_SERVER=1: api_client disabled by env")

    base = os.environ.get("JAYEON_API_BASE_URL")
    if not base:
        pytest.skip(
            "JAYEON_API_BASE_URL not set — no running gateway to test "
            "against. Start the stack and set it to enable HTTP tests."
        )

    client = httpx.Client(base_url=base.rstrip("/"), timeout=10.0)
    try:
        yield client
    finally:
        client.close()


# --------------------------------------------------------------------- #
# Markers
# --------------------------------------------------------------------- #

def pytest_collection_modifyitems(config, items):
    for item in items:
        if "real_postgres" in getattr(item, "fixturenames", []):
            item.add_marker(pytest.mark.db)
        if "api_client" in getattr(item, "fixturenames", []):
            item.add_marker(pytest.mark.server)


def pytest_configure(config):
    config.addinivalue_line(
        "markers", "db: requires real_postgres (JAYEON_DATABASE_URL or testcontainers)")
    config.addinivalue_line(
        "markers", "server: requires api_client (JAYEON_API_BASE_URL)")
    config.addinivalue_line(
        "markers",
        "open_finding: a REAL, currently-open bug — reported, not silently "
        "failing. Deselect in CI with -m 'not open_finding' until fixed.")
