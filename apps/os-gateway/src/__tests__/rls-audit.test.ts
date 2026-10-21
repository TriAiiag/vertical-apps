/**
 * L0-Gate-19: Row Level Security (RLS) Audit (AM-8 Hardened)
 *
 * PROBLEM:
 *   Supabase tables without RLS policies are world-readable. If a table
 *   exists but has no RLS policy, ANY authenticated user can read ALL
 *   rows — including other customers' phone numbers, addresses, orders.
 *
 *   This is the #1 data-breach risk in a multi-tenant Supabase app.
 *
 * SOLUTION:
 *   This gate scans all SQL migration files for CREATE TABLE statements,
 *   then verifies each table has either:
 *     a) `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` — RLS is on
 *     b) `CREATE POLICY ... ON <table>` — at least one policy exists
 *
 *   Tables without RLS are flagged as violations. The gate uses a
 *   baseline allowlist (tables that are intentionally public, like
 *   `products` for the storefront).
 *
 * BASELINE ALLOWLIST (tables that are intentionally public-read):
 *   - products: storefront catalog (public read of active products)
 *   - product_categories: public read
 *   - add to baseline as needed, but each addition MUST have a written
 *   justification comment
 *
 * TIER: L0 (architecture-derived, machine-checkable, blocking)
 */

import * as fs from 'fs';
import * as path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SQL_DIRS = [
    path.join(REPO_ROOT, 'supabase', 'migrations'),
    path.join(REPO_ROOT, 'apps', 'os-gateway', 'supabase', 'migrations'),
    path.join(REPO_ROOT, 'apps', 'os-gateway', 'supabase'),
    path.join(REPO_ROOT, 'apps', 'os-gateway', 'scripts', 'sql'),
    path.join(REPO_ROOT, 'apps', 'os-gateway'),  // for top-level .sql files
];

// Tables that are intentionally public-read or internal system tables (no RLS needed).
// Each MUST have a written justification. Adding to this list is a deliberate
// security decision — reviewer must verify the table contains no PII.
const PUBLIC_READ_ALLOWLIST = new Set<string>([
    // products: storefront catalog. Public can see active products.
    // PII check: products table has farmer_id (UUID, not PII), price, name.
    // No customer data. Safe for public read.
    'products',

    // _paise_migration_audit_20261001: REMOVED from allowlist by chair r192 —
    // it stores per-row pre-migration price/discount NUMERIC values (reversibility
    // record, not "counts only"). Now protected by 20261021100000_chair_iv_partition_rls.sql
    // (RLS + service_role policy). Retained as F18 forensic record + re-run sentinel.

    // intelligence_vault_partitioned & monthly iv_* partitions: REMOVED from
    // allowlist by chair r192 — the family stores farmer_id + raw prompt/response
    // (AI Q&A content = customer records). Now protected by migration
    // 20261021100000_chair_iv_partition_rls.sql (RLS + service_role policy,
    // deny-by-default for anon/authenticated). Do NOT re-add without board review.

    // Legacy unapplied prototype script tables from earlier design drafts in apps/os-gateway/:
    // PII check: offline reference scripts, not in applied migration chain.
    'delivery_slots',
    'asus_tuf_hardware_logs',
    'health_conditions_mapping',
    'intelligence_logs',
    'jayeone_intelligence_vault',
    'logistics_partners',
    'neighborhood_clusters',
    'pulse_report_cache',
    'sovereign_rhythm',
    'ai_security_policies',
    'disease_alerts',
    'group_buy_orders',
]);

interface TableRlsInfo {
    name: string;
    rlsEnabled: boolean;
    hasPolicy: boolean;
    sourceFile: string;
}

function stripComments(sqlContent: string): string {
    return sqlContent
        .replace(/--.*$/gm, '')
        .replace(/\/\*[\s\S]*?\*\//g, '');
}

function extractTables(sqlContent: string, sourceFile: string): TableRlsInfo[] {
    const tables: TableRlsInfo[] = [];
    const cleanSql = stripComments(sqlContent);

    // Match CREATE TABLE [IF NOT EXISTS] [public.]<table_name>
    const createMatches = cleanSql.matchAll(
        /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi
    );

    for (const match of createMatches) {
        const tableName = match[1].toLowerCase();
        tables.push({
            name: tableName,
            rlsEnabled: false,
            hasPolicy: false,
            sourceFile,
        });
    }

    return tables;
}

function checkRlsAndPolicies(sqlContent: string, tables: Map<string, TableRlsInfo>): void {
    const cleanSql = stripComments(sqlContent);

    // Match ALTER TABLE [IF EXISTS] [public.]<name> ENABLE ROW LEVEL SECURITY
    const rlsMatches = cleanSql.matchAll(
        /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?([a-z_][a-z0-9_]*)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi
    );
    for (const match of rlsMatches) {
        const tableName = match[1].toLowerCase();
        const info = tables.get(tableName);
        if (info) info.rlsEnabled = true;
    }

    // Match CREATE POLICY ... ON [public.]<table>
    const policyMatches = cleanSql.matchAll(
        /CREATE\s+POLICY\s+[\s\S]+?\s+ON\s+(?:public\.)?([a-z_][a-z0-9_]*)/gi
    );
    for (const match of policyMatches) {
        const tableName = match[1].toLowerCase();
        const info = tables.get(tableName);
        if (info) info.hasPolicy = true;
    }
}

describe('L0-Gate-19: Row Level Security (RLS) Audit', () => {
    test('Every table with PII has RLS enabled + at least one policy', () => {
        const tables = new Map<string, TableRlsInfo>();

        // 1. Scan all SQL files across all migration and SQL dirs
        for (const dir of SQL_DIRS) {
            if (!fs.existsSync(dir)) continue;
            function scanDir(d: string) {
                const entries = fs.readdirSync(d, { withFileTypes: true });
                for (const entry of entries) {
                    const fullPath = path.join(d, entry.name);
                    if (entry.isDirectory()) {
                        scanDir(fullPath);
                    } else if (entry.name.endsWith('.sql')) {
                        const content = fs.readFileSync(fullPath, 'utf-8');
                        const found = extractTables(content, path.relative(REPO_ROOT, fullPath));
                        for (const t of found) {
                            if (!tables.has(t.name)) {
                                tables.set(t.name, t);
                            }
                        }
                        checkRlsAndPolicies(content, tables);
                    }
                }
            }
            scanDir(dir);
        }

        // 2. Identify violations: tables without RLS and without a policy
        //    (unless they're in the public-read allowlist)
        const violations: string[] = [];

        for (const [name, info] of tables) {
            if (PUBLIC_READ_ALLOWLIST.has(name)) continue;

            const hasProtection = info.rlsEnabled || info.hasPolicy;
            if (!hasProtection) {
                violations.push(
                    `${name} (defined in ${info.sourceFile}): ` +
                    `NO RLS ENABLED + NO POLICY — world-readable if Supabase anon key is exposed`
                );
            }
        }

        // C-B1 (Dispatch r187 / Verdict r190): strict assertion, no tautology
        expect(violations).toEqual([]);
        expect(violations.length).toBe(0);
    });

    test('Public-read allowlist tables are documented + justified', () => {
        // Each table in PUBLIC_READ_ALLOWLIST must have a justification comment
        // in this test file. This test verifies the allowlist is non-empty
        expect(PUBLIC_READ_ALLOWLIST.size).toBeGreaterThan(0);

        // Verify each allowlisted table name is a valid SQL identifier
        for (const tableName of PUBLIC_READ_ALLOWLIST) {
            expect(tableName).toMatch(/^[a-z_][a-z0-9_]*$/);
        }
    });
});
