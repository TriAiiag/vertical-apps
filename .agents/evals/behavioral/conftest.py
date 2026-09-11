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
    """Split SQL on `;` while respecting $$ dollar-quoted bodies."""
    statements: List[str] = []
    buf: List[str] = []
    in_dollar = False
    dollar_tag: str | None = None
    i = 0
    while i < len(sql):
        ch = sql[i]
        buf.append(ch)
        if ch == "$":
            m = re.match(r"\$[A-Za-z_0-9]*\$", sql[i:])
            if m:
                tag = m.group(0)
                if not in_dollar:
                    in_dollar = True
                    dollar_tag = tag
                elif tag == dollar_tag:
                    in_dollar = False
                    dollar_tag = None
                # consume the full tag
                buf.append(sql[i + 1:i + len(tag)])
                i += len(tag)
                continue
        if not in_dollar and ch == ";":
            statements.append("".join(buf))
            buf = []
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

    failures: List[Tuple[str, str, str]] = []
    migrations = sorted(migrations_dir.glob("*.sql"))
    assert migrations, f"No migrations found in {migrations_dir}"

    for migration in migrations:
        sql = migration.read_text(encoding="utf-8", errors="replace")
        for stmt in _split_sql(sql):
            s = stmt.strip()
            if not s or s.startswith("--"):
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
