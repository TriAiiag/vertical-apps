#!/usr/bin/env python3
"""
W1 r164-D6: SQL Parse + Bind Gate (replaces the misnamed "Executed-SQL Merge Gate").

The old gate parsed and substring-scanned — it executed nothing, and its parse
step was decorative for the F-1 failure class because `pg_catalog.coalesce(1,2)`
PARSES fine (name resolution happens at analysis time, not parse time).

The new gate has four teeth, in order:

  1. PARSE       — pglast (libpg_query: the actual PostgreSQL server parser,
                   pganalyze-maintained; used by GitLab, sqlc, DuckDB's fork)
                   parses every statement of the committed migration. Zero
                   grammar errors required.
  2a. AST POLICY — walks the parse_sql_json tree and rejects any
                   pg_catalog-qualified FuncCall / TypeName / RangeVar outside
                   an explicit allowlist. Structural at the SQL-statement
                   level: formatting and comments cannot evade it.
  2b. BODY SCAN  — plpgsql function/DO bodies are opaque strings to the SQL
                   parser (PG itself does not name-analyze them at CREATE
                   time by default — that is F-A5's whole point), so the
                   allowlist is enforced textually over `pg_catalog.<ident>`
                   occurrences inside bodies. Heuristic, fail-closed, and
                   backstopped non-evadably by stage 3.
  3. LIVE BIND   — boots a real PostgreSQL (rootless pgserver binary locally;
                   `postgres:17` service container in CI via
                   W1_GATE_DATABASE_URL), creates a minimal fixture schema,
                   then inside one transaction:
                     SET check_function_bodies = on;
                     <apply the committed migration bytes>;
                     assert to_regprocedure('search_products_v2') IS NOT NULL;
                     representative 3-mode execution (browse / browse+cursor /
                     search) + keyset-exclusion + offset-ceiling + anon-deny
                     assertions; ROLLBACK; assert the function is gone.
                   check_function_bodies=on is the step that would have caught
                   F-1 before r162: unresolvable qualified names die at CREATE.
  4. REGRESSION FIXTURES — the archived r162-defective SQL (pg_catalog.position
                   IN-syntax, qualified coalesce/greatest/least/trim, real
                   cast) and a synthetic `pg_catalog.trim` probe must BOTH be
                   rejected by stage 2b. A gate that cannot fail is not a gate.

Verbatim-evidence rule (r164-D8): this script prints its own SHA-256 at
startup; every claim below is reproducible from the printed command, the
file hash, and the exit code.

Exit code: 0 = PASS, 1 = FAIL (details on stdout).
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATION_REL = "supabase/migrations/20261017000000_w1_core_fts_consolidation.sql"
MIGRATION_PATH = REPO_ROOT / MIGRATION_REL

# ─── Policy: the ONLY pg_catalog identifiers allowed in this migration ───────
# Census of the committed file (14 identifiers — matches Seat E's r164 count).
# Every entry is load-bearing; adding one requires a receipt justification.
PG_CATALOG_ALLOWLIST = {
    # functions
    "strpos",                                # space detection in term quoting (F-1 fix)
    "ts_rank",                               # relevance scoring
    "websearch_to_tsquery",                  # query construction
    "string_agg",                            # term aggregation
    "unnest",                                # array expansion
    "cardinality",                           # array length check
    "lower",                                 # case-insensitive category match
    "pg_get_function_identity_arguments",    # DO-block drop-if-exists introspection
    # types (plpgsql DECLAREs and casts must be qualified under search_path='';
    # note the AST normalizes even UNQUALIFIED casts like `::numeric` to
    # pg_catalog.numeric TypeName nodes — the structural policy therefore
    # sees strictly more than any text census, which is the point)
    "text",
    "int4",
    "bool",
    "tsquery",
    "numeric",
    "float4",
    "record",   # RETURNS TABLE desugars to SETOF record
    # catalog relations (DO-block introspection)
    "pg_proc",
    "pg_namespace",
}

PG_CATALOG_TOKEN_RE = re.compile(r"pg_catalog\.([a-zA-Z_][a-zA-Z0-9_]*)")

# ─── Fixture schema: exactly what name-resolution needs to CREATE the RPC ────
FIXTURE_SCHEMA = """
CREATE EXTENSION IF NOT EXISTS plpgsql;

DO $$ BEGIN CREATE ROLE anon NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE public.farmers (
    id   UUID PRIMARY KEY,
    name TEXT
);
CREATE TABLE public.arbiter_decisions (
    id       UUID PRIMARY KEY,
    metadata JSONB
);
CREATE TABLE public.products (
    id                 UUID PRIMARY KEY,
    name               TEXT NOT NULL,
    name_telugu        TEXT,
    price_per_unit     NUMERIC NOT NULL DEFAULT 0,
    unit               TEXT DEFAULT 'kg',
    image              TEXT,
    purity_score       NUMERIC,
    last_scan_at       TIMESTAMPTZ,
    arbiter_status     TEXT,
    category           TEXT,
    acoustic_note      TEXT,
    last_decision_id   UUID REFERENCES public.arbiter_decisions(id),
    available_quantity NUMERIC DEFAULT 0,
    farmer_id          UUID REFERENCES public.farmers(id),
    is_active          BOOLEAN NOT NULL DEFAULT true,
    search_vector      TSVECTOR,
    created_at         TIMESTAMPTZ DEFAULT now()
);
"""

# 30 products: browse page 1 = 16 rows, page 2 = 14; 10 tomato, 10 onion,
# 10 groundnut; strictly descending created_at one minute apart.
FIXTURE_SEED = r"""
DO $seed$
DECLARE
    i INT;
    f UUID := '11111111-1111-1111-1111-111111111111';
    d UUID := '22222222-2222-2222-2222-222222222222';
BEGIN
    INSERT INTO public.farmers (id, name) VALUES (f, 'Fixture Farmer');
    INSERT INTO public.arbiter_decisions (id, metadata)
        VALUES (d, '{"ndmi": 0.42, "nitrogen_status": "sufficient"}'::jsonb);
    FOR i IN 1..30 LOOP
        INSERT INTO public.products (
            id, name, name_telugu, price_per_unit, category, farmer_id,
            last_decision_id, is_active, search_vector, created_at
        ) VALUES (
            ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
            CASE WHEN i % 3 = 0 THEN 'Fixture Tomato ' || i
                 WHEN i % 3 = 1 THEN 'Fixture Onion ' || i
                 ELSE 'Fixture Groundnut ' || i END,
            'ఫిక్స్‌చర్ ' || i,
            1000 + i,
            CASE WHEN i % 3 = 0 THEN 'Vegetables' ELSE 'Groceries' END,
            f, d, true,
            to_tsvector('simple',
                CASE WHEN i % 3 = 0 THEN 'fixture tomato ' || i
                     WHEN i % 3 = 1 THEN 'fixture onion ' || i
                     ELSE 'fixture groundnut ' || i END),
            now() - (i || ' minutes')::interval
        );
    END LOOP;
END
$seed$;
"""

# ─── Regression fixtures (must be REJECTED) ──────────────────────────────────
R162_DEFECTIVE_SQL = """
CREATE OR REPLACE FUNCTION public.regression_r162_defective()
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v INT;
BEGIN
    -- F-1 class, verbatim from the r162 findings:
    SELECT pg_catalog.position(' ' IN 'abc') INTO v;             -- IN-syntax
    v := pg_catalog.greatest(pg_catalog.coalesce(NULL, 1), 2);   -- qualified keywords
    v := pg_catalog.least(3, 4);
    PERFORM pg_catalog.trim('  x  ');                            -- unlisted token (F-A5)
    v := 0.0::pg_catalog.real;                                  -- qualified type
END $$;
"""

SYNTHETIC_TRIM_PROBE_SQL = """
CREATE OR REPLACE FUNCTION public.regression_synthetic_trim()
RETURNS text LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    RETURN pg_catalog.trim('  probe  ');
END $$;
"""

VALID_PROBE_SQL = """
CREATE OR REPLACE FUNCTION public.regression_valid_probe()
RETURNS text LANGUAGE sql SET search_path = '' AS $$
    SELECT pg_catalog.strpos('a b', ' ')::text;
$$;
"""


def self_sha256() -> str:
    return hashlib.sha256(Path(__file__).read_bytes()).hexdigest().upper()


def stage1_parse(sql_text: str) -> int:
    """Stage 1: pglast parse — the actual PostgreSQL grammar. Returns stmt count."""
    import pglast
    stmts = list(pglast.parse_sql(sql_text))
    return len(stmts)


def stage2a_ast_policy(sql_text: str) -> list[str]:
    """Stage 2a: structural allowlist over the SQL-level parse tree."""
    import pglast
    tree = json.loads(pglast.parser.parse_sql_json(sql_text))
    violations: list[str] = []

    def check_qualified(parts: list, kind: str) -> None:
        svals = [
            p.get("String", {}).get("sval", "")
            for p in parts if isinstance(p, dict)
        ]
        if len(svals) >= 2 and svals[0] == "pg_catalog":
            ident = svals[-1]
            if ident not in PG_CATALOG_ALLOWLIST:
                violations.append(f"pg_catalog.{ident} ({kind}) not on allowlist")

    def walk(node) -> None:
        if isinstance(node, dict):
            if "funcname" in node:                      # FuncCall
                check_qualified(node["funcname"], "FuncCall")
            if "names" in node and isinstance(node["names"], list):
                check_qualified(node["names"], "TypeName")
            if node.get("catalogname") or node.get("schemaname"):
                # Seat A r165 review: schema-qualified relations live in
                # `schemaname` (catalogname is the DB qualifier) — check BOTH.
                for qual_key, rel in (("catalogname", node.get("catalogname")),
                                      ("schemaname", node.get("schemaname"))):
                    if qual_key and rel == "pg_catalog":
                        relname = node.get("relname", "")
                        if relname not in PG_CATALOG_ALLOWLIST:
                            violations.append(f"pg_catalog.{relname} (RangeVar/{qual_key}) not on allowlist")
            for val in node.values():
                walk(val)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(tree)
    return violations


def stage2b_body_scan(sql_text: str) -> list[str]:
    """Stage 2b: allowlist over pg_catalog.<ident> tokens INCLUDING the insides
    of dollar-quoted plpgsql bodies (opaque to the SQL parser). Fail-closed."""
    found = set(PG_CATALOG_TOKEN_RE.findall(sql_text))
    return sorted(f"pg_catalog.{ident} not on allowlist" for ident in found - PG_CATALOG_ALLOWLIST)


def _connect(uri: str):
    import psycopg
    return psycopg.connect(uri, autocommit=True)


def get_pg_uri() -> str:
    """CI provides W1_GATE_DATABASE_URL (postgres:17 service container);
    locally we boot pgserver's bundled rootless PostgreSQL (a real server).

    Deliberately does NOT fall back to the generic DATABASE_URL: ambient
    environments may carry an unrelated DATABASE_URL (e.g. a SQLite file:
    URL), and a gate must not silently bind itself to the wrong backend.
    """
    env_uri = os.environ.get("W1_GATE_DATABASE_URL")
    if env_uri:
        return env_uri
    import pgserver
    return pgserver.get_server(
        pgdata=str(REPO_ROOT / ".w1_gate_pgdata")
    ).get_uri()


def stage3_live_bind() -> dict:
    """Stage 3: CREATE with check_function_bodies=on + 3-mode execution +
    ROLLBACK isolation proof, against a real PostgreSQL."""
    migration_sql = MIGRATION_PATH.read_text(encoding="utf-8")
    uri = get_pg_uri()
    out: dict = {"backend": "postgres:17-service" if os.environ.get("W1_GATE_DATABASE_URL") else "pgserver-local"}

    with _connect(uri) as conn:
        cur = conn.cursor()

        cur.execute("DROP SCHEMA IF EXISTS public CASCADE;")
        cur.execute("CREATE SCHEMA public;")
        cur.execute(FIXTURE_SCHEMA)
        cur.execute(FIXTURE_SEED)

        cur.execute("BEGIN")
        cur.execute("SET LOCAL check_function_bodies = on")
        try:
            cur.execute(migration_sql)  # committed bytes, verbatim
        except Exception as e:
            conn.rollback()
            out["apply"] = f"FAIL: {str(e).splitlines()[0][:200]}"
            return out

        cur.execute(
            "SELECT to_regprocedure('public.search_products_v2(TEXT[], TEXT, INT, INT, TIMESTAMPTZ, UUID)') IS NOT NULL"
        )
        out["created_in_txn"] = bool(cur.fetchone()[0])

        # Mode 1: browse page 1.
        cur.execute("SELECT count(*) FROM public.search_products_v2(NULL, NULL, 16, 0, NULL, NULL)")
        out["browse_p1_rows"] = cur.fetchone()[0]

        # Mode 2: browse page 2 via keyset cursor from the page-1 anchor row.
        # The anchor is the LAST row of page 1 (oldest within the page) —
        # mirroring the route's `productsData[productsData.length - 1]`.
        cur.execute(
            "SELECT created_at, id FROM public.search_products_v2(NULL, NULL, 16, 0, NULL, NULL)"
            " ORDER BY created_at ASC, id ASC LIMIT 1"
        )
        anchor = cur.fetchone()
        cur.execute(
            "SELECT count(*) FROM public.search_products_v2(NULL, NULL, 16, 0, %s, %s)",
            (anchor[0], anchor[1]),
        )
        out["browse_p2_rows"] = cur.fetchone()[0]
        cur.execute(
            "SELECT count(*) FROM public.search_products_v2(NULL, NULL, 16, 0, %s, %s) WHERE id = %s",
            (anchor[0], anchor[1], anchor[1]),
        )
        out["keyset_excludes_anchor"] = cur.fetchone()[0] == 0

        # Mode 3: search + offset paging.
        cur.execute("SELECT count(*) FROM public.search_products_v2(ARRAY['tomato'], NULL, 16, 0, NULL, NULL)")
        out["search_rows"] = cur.fetchone()[0]
        cur.execute("SELECT count(*) FROM public.search_products_v2(ARRAY['tomato'], NULL, 16, 1, NULL, NULL)")
        out["search_offset_rows"] = cur.fetchone()[0]

        # D3 offset ceiling: hostile 1e9 offset executes WITHOUT error (the
        # least() clamp prevents both an error and a deep scan). NOTE (Seat A
        # r165 review): at 30 fixture rows this cannot DISCRIMINATE clamp-vs-
        # no-clamp by row counts — the executable proof of the clamp value is
        # the eval's substring pin + this no-error execution proof.
        cur.execute("SELECT count(*) FROM public.search_products_v2(ARRAY['tomato'], NULL, 16, 1000000000, NULL, NULL)")
        out["offset_ceiling_no_error"] = True

        # Privilege matrix, live: anon must be denied execution. The probe
        # runs inside a SAVEPOINT because a permission error would otherwise
        # abort the whole verification transaction.
        cur.execute("SAVEPOINT anon_test")
        # SET LOCAL ROLE outside the try: a failure of the SET itself must
        # not be miscounted as "denied" (Seat A r165 review, F11).
        cur.execute("SET LOCAL ROLE anon")
        try:
            cur.execute("SELECT count(*) FROM public.search_products_v2(NULL, NULL, 16, 0, NULL, NULL)")
            out["anon_denied"] = False
        except Exception:
            out["anon_denied"] = True
        finally:
            # Roll the savepoint back either way: undoes both the SET LOCAL
            # ROLE and, when denied, the error-poisoned subtransaction state.
            cur.execute("ROLLBACK TO SAVEPOINT anon_test")
            cur.execute("RELEASE SAVEPOINT anon_test")

        conn.rollback()

        cur.execute(
            "SELECT to_regprocedure('public.search_products_v2(TEXT[], TEXT, INT, INT, TIMESTAMPTZ, UUID)') IS NULL"
        )
        out["gone_after_rollback"] = bool(cur.fetchone()[0])

    out["apply"] = "OK"
    return out


def main() -> int:
    print(f"[w1-sql-gate] self SHA-256: {self_sha256()}")
    print(f"[w1-sql-gate] target: {MIGRATION_REL}")
    mig_sha = hashlib.sha256(MIGRATION_PATH.read_bytes()).hexdigest().upper()
    print(f"[w1-sql-gate] migration SHA-256: {mig_sha}")

    sql_text = MIGRATION_PATH.read_text(encoding="utf-8")
    failures: list[str] = []

    # Stage 1: parse
    try:
        n = stage1_parse(sql_text)
        print(f"[stage1:parse] PASS — {n} statements, 0 grammar errors")
    except Exception as e:
        print(json.dumps({"pass": False, "stage": "parse", "error": str(e)}))
        return 1

    # Stage 2a: SQL-level AST policy
    v2a = stage2a_ast_policy(sql_text)
    if v2a:
        failures.extend(v2a)
        print(f"[stage2a:ast-policy] FAIL — {len(v2a)} violation(s): " + "; ".join(v2a))
    else:
        print("[stage2a:ast-policy] PASS — all pg_catalog references within allowlist (structural)")

    # Stage 2b: body scan (covers dollar-quoted internals)
    v2b = stage2b_body_scan(sql_text)
    if v2b:
        failures.extend(v2b)
        print(f"[stage2b:body-scan] FAIL — {len(v2b)} violation(s): " + "; ".join(v2b))
    else:
        print("[stage2b:body-scan] PASS — no non-allowlisted pg_catalog tokens in bodies")

    # Stage 4: regression fixtures — MUST be rejected (by 2a or 2b).
    for name, fixture in [
        ("r162-defective", R162_DEFECTIVE_SQL),
        ("synthetic-trim", SYNTHETIC_TRIM_PROBE_SQL),
    ]:
        fv = stage2a_ast_policy(fixture) + stage2b_body_scan(fixture)
        if fv:
            print(f"[stage4:regression] {name}: correctly REJECTED ({fv[0]})")
        else:
            failures.append(f"regression fixture {name} was NOT rejected")
            print(f"[stage4:regression] {name}: NOT REJECTED — GATE FAILURE")

    # Control: a valid allowlisted call must pass the policy (gate must not
    # be a blanket rejector).
    if stage2a_ast_policy(VALID_PROBE_SQL) or stage2b_body_scan(VALID_PROBE_SQL):
        failures.append("valid probe (pg_catalog.strpos) wrongly rejected")
        print("[stage4:control] valid probe WRONGLY REJECTED — GATE FAILURE")
    else:
        print("[stage4:control] valid probe (pg_catalog.strpos) correctly accepted")

    # Stage 3: live bind. Two skippable modes (r164-D10 split):
    #   W1_GATE_STATIC_ONLY=1  — J2 lane: skip WITHOUT recording a failure
    #                           (J4 owns the live proof; J2 stays fast).
    #   W1_GATE_SKIP_LIVE=1    — recorded-and-NOT-green: for receipts that
    #                           must disclose an unavailable live backend.
    if os.environ.get("W1_GATE_STATIC_ONLY") == "1":
        print("[stage3:live-bind] SKIPPED (W1_GATE_STATIC_ONLY=1 — static lane; J4 owns live)")
    elif os.environ.get("W1_GATE_SKIP_LIVE") == "1":
        print("[stage3:live-bind] SKIPPED (W1_GATE_SKIP_LIVE=1) — recorded, NOT green")
        failures.append("live-bind stage skipped (recorded)")
    else:
        try:
            import psycopg  # noqa: F401
            live = stage3_live_bind()
            pretty = json.dumps(live, indent=2, default=str)
            live_ok = (
                live.get("apply") == "OK"
                and live.get("created_in_txn") is True
                and live.get("gone_after_rollback") is True
                and live.get("browse_p1_rows") == 16
                and live.get("browse_p2_rows") == 14
                and live.get("keyset_excludes_anchor") is True
                and live.get("search_rows") == 10
                and live.get("search_offset_rows") == 9  # 10 matches, offset 1 skips the first
                and live.get("offset_ceiling_no_error") is True
                and live.get("anon_denied") is True
            )
            print(f"[stage3:live-bind] {'PASS' if live_ok else 'FAIL'}\n{pretty}")
            if not live_ok:
                failures.append("live-bind assertions failed (see JSON above)")
        except ImportError:
            failures.append("psycopg not installed — live-bind unavailable")
            print("[stage3:live-bind] FAIL — psycopg not installed")
        except Exception as e:
            failures.append(f"live-bind error: {e}")
            print(f"[stage3:live-bind] FAIL — {e}")

    verdict = {
        "pass": len(failures) == 0,
        "stages": ["parse", "ast-policy", "body-scan", "live-bind", "regression-fixtures"],
        "live_bind": "skipped-static-only" if os.environ.get("W1_GATE_STATIC_ONLY") == "1" else "executed",
        "migration_sha256": mig_sha,
        "gate_self_sha256": self_sha256(),
        "failures": failures,
    }
    print("[w1-sql-gate] VERDICT:", json.dumps(verdict))
    return 0 if verdict["pass"] else 1


if __name__ == "__main__":
    sys.exit(main())
