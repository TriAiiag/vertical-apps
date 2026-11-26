// =====================================================================
// WO-IC-001 FINAL (T4) — migration static contract.
// Byte-identical mirrors + binding spec assertions (J1/J2/J3, W1/W2/W4).
// The DYNAMIC SQL oracles (service_role hold, owner-only classification,
// settlement conservation/replay, two-session race) live in
// ./sql-oracles/ and are gated behind the #169 four-pin replay gate +
// a separate owner run GO — they are NOT-RUN in this suite.
// Authority: #145/7196510756 (W1/W2/W7), #145/7198295045.
// =====================================================================

import * as fs from "fs";
import * as path from "path";

const GATEWAY_ROOT = path.join(__dirname, "..", "..", ".."); // apps/os-gateway
const REPO_ROOT = path.join(GATEWAY_ROOT, "..", ".."); // repository root
const REPO_MIGRATIONS = path.join(REPO_ROOT, "supabase", "migrations");
const MIRROR_MIGRATIONS = path.join(GATEWAY_ROOT, "supabase", "migrations");

const FILENAME = "20261201000000_identity_containment_hold.sql";

function readMigration(base: string): Buffer {
    const p = path.join(base, FILENAME);
    expect(fs.existsSync(p)).toBe(true);
    return fs.readFileSync(p);
}

let primary: Buffer;
let mirror: Buffer;
let sql: string;

beforeAll(() => {
    primary = readMigration(REPO_MIGRATIONS);
    mirror = readMigration(MIRROR_MIGRATIONS);
    sql = primary.toString("utf-8");
});

describe("mirrored migration contract", () => {
    it("root and app mirrors are byte-identical", () => {
        expect(Buffer.compare(primary, mirror)).toBe(0);
    });

    it("is a single, deterministic file with no CRLF drift", () => {
        expect(primary).not.toContain("\r\n");
    });
});

describe("W1/W2: provenance columns and containment guards", () => {
    it("adds nullable provenance columns (no NOT NULL on the 36 existing rows)", () => {
        expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS provenance_class TEXT/);
        expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS isolated_at TIMESTAMPTZ/);
        expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS provenance_note_ref TEXT/);
        expect(sql).not.toMatch(/provenance_class TEXT NOT NULL/);
    });

    it("enumerates exactly the four sanctioned provenance classes", () => {
        expect(sql).toMatch(/'synthetic',\s*'verified_real',\s*'unknown',\s*'post_containment_auth'/);
    });

    it("M-B trigger function is non-DEFINER (binds service_role even when auth.uid() is NULL)", () => {
        const fnStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.farmers_identity_containment()");
        expect(fnStart).toBeGreaterThan(-1);
        const body = sql.slice(fnStart, sql.indexOf("$$;", fnStart));
        expect(body).not.toMatch(/SECURITY DEFINER/);
        expect(body).toMatch(/SECURITY INVOKER/);
    });

    it("held rows deny non-owner UPDATE and DELETE; owner path is session_user-verified via the owner predicate", () => {
        const fnStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.farmers_identity_containment()");
        const body = sql.slice(fnStart, sql.indexOf("$$;", fnStart));
        expect(body).toMatch(/public\.th_is_owner_session\(\)/);
        expect(body).toMatch(/DELETE denied for non-owner/);
        expect(body).toMatch(/held farmer row/);
    });

    it("th_is_owner_session: production 'postgres' + disposable-env superuser/DB-owner, supabase_admin excluded, app roles never qualify", () => {
        const fnStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.th_is_owner_session()");
        const body = sql.slice(fnStart, sql.indexOf("$$;", fnStart));
        expect(body).toMatch(/session_user = 'postgres'/);
        expect(body).toMatch(/rolsuper/);
        expect(body).toMatch(/pg_database_owner/);
        expect(body).toMatch(/session_user <> 'supabase_admin'/);
    });

    it("J1: exhaustive schema-independent settlement delta predicate (no field enumeration)", () => {
        expect(sql).toMatch(
            /\(to_jsonb\(NEW\)\s*-\s*ARRAY\['cumulative_turnover',\s*'updated_at'\]\)\s+IS NOT DISTINCT FROM\s+\(to_jsonb\(OLD\)\s*-\s*ARRAY\['cumulative_turnover',\s*'updated_at'\]\)/
        );
    });

    it("J1: no non-settlement timestamp-only loophole on held rows", () => {
        const fnStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.farmers_identity_containment()");
        const body = sql.slice(fnStart, sql.indexOf("$$;", fnStart));
        // The held lock is checked for ALL non-owner updates after the
        // settlement exception — a bare updated_at bump outside settlement
        // still reaches the held-row exception.
        const settlementIdx = body.indexOf("cumulative_turnover IS DISTINCT FROM OLD.cumulative_turnover");
        const heldIdx = body.indexOf("held farmer row");
        expect(settlementIdx).toBeGreaterThan(-1);
        expect(heldIdx).toBeGreaterThan(settlementIdx);
    });

    it("settlement boundary: NOLOGIN non-superuser role owns ONLY the settlement RPC; no membership, no BYPASSRLS", () => {
        expect(sql).toMatch(/CREATE ROLE th_settlement_executor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS/);
        expect(sql).toMatch(/ALTER FUNCTION public\.settle_payout_tcs\([^)]*\)\s+OWNER TO th_settlement_executor/);
        expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.settle_payout_tcs\([^)]*\)\s+TO service_role/);
        expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.settle_payout_tcs\([^)]*\)\s+FROM PUBLIC, anon, authenticated/);
        // No PERSISTENT membership for either executor role: the only
        // GRANTs are the temporary current_user memberships inside the
        // ownership-transfer DO blocks, each paired with an immediate
        // REVOKE in the same transaction (and the census asserts zero
        // members at the end). No app role ever gains membership.
        expect(sql).not.toMatch(
            /GRANT th_(settlement|grant)_executor TO (PUBLIC|anon|authenticated|service_role|authenticator)/i
        );
        expect(sql).toMatch(/GRANT th_settlement_executor TO %I/);
        expect(sql).toMatch(/GRANT th_grant_executor TO %I/);
        expect(sql).toMatch(/REVOKE th_settlement_executor FROM %I/);
        expect(sql).toMatch(/REVOKE th_grant_executor FROM %I/);
    });

    it("keeps the settle RPC signature and transaction semantics (no money-lane redesign)", () => {
        // The migration must NOT redeclare the settle_payout_tcs body.
        expect(sql).not.toMatch(/CREATE OR REPLACE FUNCTION public\.settle_payout_tcs/);
    });

    it("J2: grant_farmer_role is a restricted definer; EXECUTE service_role only", () => {
        expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.grant_farmer_role\(p_auth_uid UUID\)/);
        expect(sql).toMatch(/SECURITY DEFINER/);
        expect(sql).toMatch(/ALTER FUNCTION public\.grant_farmer_role\(UUID\) OWNER TO th_grant_executor/);
        expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.grant_farmer_role\(UUID\)\s+FROM PUBLIC, anon, authenticated/);
        expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.grant_farmer_role\(UUID\) TO service_role/);
    });

    it("J2: promotion requires non-held provenance and admits only customer -> farmer (idempotent on re-entry)", () => {
        const fnStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.grant_farmer_role");
        const body = sql.slice(fnStart, sql.indexOf("$$;", fnStart));
        expect(body).toMatch(/v_farmer_provenance NOT IN \('post_containment_auth', 'verified_real'\)/);
        expect(body).toMatch(/only customer -> farmer promotion is allowed/);
        expect(body).toMatch(/already_farmer/);
        expect(body).toMatch(/p_auth_uid IS NULL/); // 3VL fail-closed
    });

    it("J2: the profiles role trigger admits ONLY the owner session (predicate) or the exact customer->farmer definer transition", () => {
        const fnStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.preserve_profile_role()");
        const body = sql.slice(fnStart, sql.indexOf("$$;", fnStart));
        expect(body).toMatch(/public\.th_is_owner_session\(\)/);
        expect(body).toMatch(/current_user = 'th_grant_executor'/);
        expect(body).toMatch(/OLD\.role = 'customer'/);
        expect(body).toMatch(/NEW\.role = 'farmer'/);
        expect(body).not.toMatch(/auth\.uid\(\) IS NULL/); // the old service_role hole is gone
    });

    it("M-R: admin_reclassify_provenance is owner-only (session_user predicate) with EXECUTE revoked from every app role", () => {
        const fnStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.admin_reclassify_provenance(");
        const body = sql.slice(fnStart, sql.indexOf("$$;", fnStart));
        expect(body).toMatch(/IF NOT public\.th_is_owner_session\(\) THEN/);
        expect(sql).toMatch(
            /REVOKE EXECUTE ON FUNCTION public\.admin_reclassify_provenance\(UUID, TEXT, TEXT\)\s+FROM PUBLIC, anon, authenticated, service_role/
        );
    });

    it("non-owner INSERT is forced to post_containment_auth with no prefill and zero turnover", () => {
        const fnStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.farmers_identity_containment()");
        const body = sql.slice(fnStart, sql.indexOf("$$;", fnStart));
        expect(body).toMatch(/NEW\.provenance_class := 'post_containment_auth'/);
        expect(body).toMatch(/nonzero cumulative_turnover/);
        expect(body).toMatch(/may not self-verify/);
        expect(body).toMatch(/requires an actual auth user_id mapping/);
    });
});

describe("W3/J3: normalized phone index and census", () => {
    it("declares th_normalize_phone IMMUTABLE", () => {
        expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.th_normalize_phone\(p_phone TEXT\)/);
        expect(sql).toMatch(/IMMUTABLE/);
    });

    it("census uses HAVING count\\(\\*\\) > 1 and STOPS the migration on collisions", () => {
        expect(sql).toMatch(/HAVING count\(\*\) > 1/);
        expect(sql).toMatch(/Migration halted WITHOUT modifying rows/);
    });

    it("creates partial normalized unique indexes on farmers.phone and customers.phone_number", () => {
        expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS idx_farmers_normalized_phone/);
        expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_normalized_phone/);
        expect(sql).toMatch(/WHERE public\.th_normalize_phone\(phone\) IS NOT NULL/);
        expect(sql).toMatch(/WHERE public\.th_normalize_phone\(phone_number\) IS NOT NULL/);
    });
});

describe("W4: buyer auto-claim removal", () => {
    it("drops the on_customer_profile_created trigger and leaves link_customer_to_auth inert", () => {
        expect(sql).toMatch(/DROP TRIGGER IF EXISTS on_customer_profile_created ON public\.profiles/);
        expect(sql).toMatch(/intentionally INERT/);
        expect(sql).toMatch(/must NOT[\s\S]*?be recreated/);
    });
});

describe("forward-only, data-preserving, defense-in-depth", () => {
    it("RLS restrictive policy is additive (AND-composed), not permissive OR", () => {
        expect(sql).toMatch(/CREATE POLICY "farmers_held_containment_restrict" ON public\.farmers\s+AS RESTRICTIVE/);
        expect(sql).not.toMatch(/CREATE POLICY "farmers_held_containment_restrict"[^;]*PERMISSIVE/i);
    });

    it("contains no destructive DDL and no row-data mutation (all 36 rows preserved)", () => {
        expect(sql).not.toMatch(/DROP TABLE/i);
        expect(sql).not.toMatch(/DROP COLUMN/i);
        expect(sql).not.toMatch(/TRUNCATE/i);
        // No top-level data UPDATE/INSERT/DELETE against farmers: strip all
        // $$-quoted bodies (function bodies + DO blocks) first, then assert
        // nothing outside them mutates farmer rows.
        const stripped = sql.replace(/\$\$[\s\S]*?\$\$/g, "$$STRIPPED$$");
        expect(stripped).not.toMatch(/^(UPDATE|INSERT INTO|DELETE FROM)\s+public\.farmers/mi);
        expect(stripped).not.toMatch(/^(UPDATE|INSERT INTO|DELETE FROM)\s+public\.customers/mi);
    });

    it("post-migration privilege self-verification block exists (fail-closed grant matrix check)", () => {
        expect(sql).toMatch(/WO-IC-001 verify/);
        // PG16+ implicit creation-admin rows (holder: DB-owner roles) are
        // allowed; every NON-OWNER member fails the census, and app roles
        // get their own loud assertion.
        expect(sql).toMatch(/zero NON-OWNER members/);
        expect(sql).toMatch(/APP ROLE holds executor membership/);
        expect(sql).toMatch(/anon', 'authenticated', 'service_role', 'authenticator/);
        expect(sql).toMatch(/still granted to PUBLIC\/anon\/authenticated/);
    });

    it("is wrapped in a single forward-only transaction", () => {
        // The file opens with a documentation header; the first actual
        // statement must be BEGIN; and the last must be COMMIT;.
        const statements = sql
            .split("\n")
            .filter((l) => !l.trim().startsWith("--") && l.trim() !== "")
            .join("\n")
            .trim();
        expect(statements.startsWith("BEGIN;")).toBe(true);
        expect(statements.endsWith("COMMIT;")).toBe(true);
    });
});
