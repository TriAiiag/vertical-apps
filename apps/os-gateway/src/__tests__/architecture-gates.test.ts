/**
 * L0 Architecture-Derived Gates — Machine-Checkable
 *
 * These tests are derived from the CODEBASE INVENTORY, not from past mistakes.
 * They catch CLASSES of issues (all routes without auth, all pages without auth,
 * all customer responses with PII fields) rather than specific instances.
 *
 * Run: npx jest architecture-gates --verbose
 *
 * If any of these fail, the CODEBASE has an architectural issue —
 * not a specific bug that needs patching, but a class of vulnerability
 * that the architecture itself exposes.
 *
 * Professional standard: STRIDE/LINDDUN threat model → each threat →
 * a machine-checkable gate. These are those gates.
 */

import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

// NOTE: __dirname is apps/os-gateway/src/__tests__ — to reach the monorepo
// root (vertical-apps/) we need 4 levels up, not 3. The original v6 file used
// '../../..' which silently resolved to vertical-apps/apps (the apps dir),
// then joined 'apps' again — producing vertical-apps/apps/apps (non-existent).
// Every gate that scanned directories was therefore scanning NOTHING and
// passing vacuously. This was caught by the v7 adversarial review on
// 2026-07-18. If you change the test layout, re-derive this path carefully.
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const APPS_DIR = path.join(REPO_ROOT, 'apps');

// ═══════════════════════════════════════════════════════════════
// GATE 1: AUTHORIZATION MATRIX — every sensitive route has auth
// ═══════════════════════════════════════════════════════════════
// Derived from: CODEBASE_INVENTORY.md showing 12 routes with ⚠️ NONE auth
// STRIDE threat: Spoofing + Elevation of Privilege
// This catches the CLASS: any sensitive route missing auth —
// not just the specific routes we've already patched.

describe('L0-Gate-1: Authorization Matrix', () => {
    const routesDir = path.join(APPS_DIR, 'os-gateway', 'src', 'app', 'api');

    const PUBLIC_ALLOWLIST = new Set([
        '/api/health',
        '/api/auth/otp/send',
        '/api/auth/otp/verify',
        '/api/orders/payment-verify',  // Razorpay callback (signature verified)
        '/api/orders/webhook',         // Razorpay webhook (signature verified)
        '/api/webhook/revalidate',     // Supabase webhook (Bearer secret)
        '/api/sms-ingest',             // SMS gateway (shared secret)
        '/api/public/products',
        '/api/public/farms',
        '/api/public/trace',           // trace/[decisionId]
        '/api/public/vitality-stats',
        '/api/coupons/apply',          // Public coupon application endpoint
        '/api/wishlist',               // Session-based wishlist endpoint
    ]);

    function getAllRoutes(): string[] {
        const routes: string[] = [];
        function scan(dir: string) {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    scan(fullPath);
                } else if (entry.name === 'route.ts') {
                    const relPath = path.relative(
                        path.join(APPS_DIR, 'os-gateway', 'src', 'app', 'api'),
                        fullPath
                    ).replace(/\\/g, '/').replace('/route.ts', '');
                    routes.push(`/api/${relPath}`);
                }
            }
        }
        if (fs.existsSync(routesDir)) scan(routesDir);
        return routes;
    }

    function getRouteAuth(routePath: string): string[] {
        const filePath = path.join(
            routesDir,
            routePath.replace('/api/', '').replace(/\//g, path.sep),
            'route.ts'
        );
        if (!fs.existsSync(filePath)) return [];
        const content = fs.readFileSync(filePath, 'utf-8');
        const guards: string[] = [];
        if (routePath === '/api/public/order-receipt' &&
            content.includes("verifyOrderProof(token, 'receipt:')") &&
            content.includes('if (!token || !proof) return orderLinkRecovery()')) {
            guards.push('receipt proof');
        }
        const trackAlias = routePath === '/api/public/orders/track' || routePath === '/api/orders/track/public';
        const trackLanding = routePath === '/api/public/order-tracking';
        if ((trackAlias && content.includes('GET = getGuestTimeline')) ||
            (trackLanding && content.includes('await readGuestTimeline(request, token)'))) {
            const tracking = fs.readFileSync(path.join(routesDir, '../../lib/security/guest-order-tracking.ts'), 'utf-8');
            const proof = tracking.indexOf("verifyOrderProof(token, 'track:')");
            const failure = tracking.indexOf('if (!proof) return null;', proof);
            const read = tracking.indexOf('await getSupabaseServerAdmin().from', failure);
            if (proof >= 0 && failure > proof && read > failure &&
                (!trackAlias || tracking.includes('await readGuestTimeline(request, token)'))) {
                guards.push('tracking proof');
            }
        }
        for (const guard of [
            'requireAdminSession', 'requireFarmerSession', 'requireCustomerSession',
            'requireReviewerSession', 'requireCronSecret', 'requireRole',
            'withFarmerAuth', 'withCustomerAuth', 'withAdminAuth',
            'checkRateLimit', 'verifyAdminSession', 'verifyCSRF',
            'requireCronSecret'
        ]) {
            if (content.includes(guard)) guards.push(guard);
        }
        return guards;
    }

    test('Every non-public route has at least one auth guard', () => {
        const routes = getAllRoutes();
        const violations: string[] = [];

        for (const route of routes) {
            // Check if route is in public allowlist (prefix match)
            const isPublic = Array.from(PUBLIC_ALLOWLIST).some(pub =>
                route.startsWith(pub) || pub.startsWith(route)
            );
            if (isPublic) continue;

            // Also allow test routes
            if (route.includes('/test-')) continue;

            const guards = getRouteAuth(route);
            if (guards.length === 0) {
                violations.push(`${route} — NO AUTH GUARD`);
            }
        }
        if (violations.length > 0) {
            console.error('Authorization gate violations:\n' + violations.join('\n'));
        }
        expect(violations).toEqual([]);
    });

    test('All /api/admin/* routes have requireAdminSession or verifyAdminSession', () => {
        const routes = getAllRoutes().filter(r => r.includes('/api/admin/'));
        const violations: string[] = [];

        for (const route of routes) {
            const guards = getRouteAuth(route);
            // Admin-tier guards: full admin OR reviewer (reviewers are a
            // scoped admin role for scan adjudication — see route-guards.ts).
            const hasAdminGuard = guards.some(g =>
                g === 'requireAdminSession' || g === 'verifyAdminSession' ||
                g === 'withAdminAuth' || g === 'requireReviewerSession'
            );
            if (!hasAdminGuard) {
                violations.push(`${route} — guards: [${guards.join(', ')}]`);
            }
        }

        expect(violations).toEqual([]);
    });
});

// ═══════════════════════════════════════════════════════════════
// GATE 2: PRIVACY FIELD-PROJECTION — customer responses don't leak PII
// ═══════════════════════════════════════════════════════════════
// Derived from: STRIDE Information Disclosure + LINDDUN Disclosure
// Catches the CLASS: any customer-facing API returning sensitive fields —
// not just the specific "GPS coordinates visible" past mistake.

describe('L0-Gate-2: Privacy Field Projection', () => {
    const publicRoutesDir = path.join(APPS_DIR, 'os-gateway', 'src', 'app', 'api', 'public');

    // Fields that must NEVER appear in customer-facing API responses
    const FORBIDDEN_FIELDS = [
        'gps_lat', 'gps_lng', 'gps_accuracy', 'gps_coordinates',
        'deviceUID', 'device_uid', 'device_id',
        'bank_account_number', 'ifsc_code', 'upi_id', 'payout_upi_id',
        'passbook_url', 'kyc_status', 'kyf_status',
        'plot_boundary', 'geofence_waypoints',
        'phone_number',  // customers see name, not farmer's phone
    ];

    test('No public API route returns forbidden PII fields', () => {
        const violations: string[] = [];

        function scanRoutes(dir: string) {
            if (!fs.existsSync(dir)) return;
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    scanRoutes(fullPath);
                } else if (entry.name === 'route.ts') {
                    const content = fs.readFileSync(fullPath, 'utf-8');
                    for (const field of FORBIDDEN_FIELDS) {
                        // Check if field appears in .select() calls (indicating it's returned)
                        const selectPattern = new RegExp(`\\.select\\([^)]*${field}`, 'i');
                        if (selectPattern.test(content)) {
                            violations.push(`${path.relative(REPO_ROOT, fullPath)}: returns '${field}'`);
                        }
                    }
                }
            }
        }

        scanRoutes(publicRoutesDir);
        expect(violations).toEqual([]);
    });

    test('No public API route returns raw GPS coordinates in response', () => {
        const violations: string[] = [];

        function scanRoutes(dir: string) {
            if (!fs.existsSync(dir)) return;
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    scanRoutes(fullPath);
                } else if (entry.name === 'route.ts') {
                    const content = fs.readFileSync(fullPath, 'utf-8');
                    // Check for patterns that return GPS to customer
                    if (content.match(/location.*lat|location.*lng|coords\.(lat|lng)/i) &&
                        !content.includes('gps_verified') &&  // boolean is OK
                        !content.includes('locationVerified') && // boolean is OK
                        !content.includes('area_name')) {      // area name is OK
                        violations.push(`${path.relative(REPO_ROOT, fullPath)}: may return raw GPS coordinates`);
                    }
                }
            }
        }

        scanRoutes(publicRoutesDir);
        expect(violations).toEqual([]);
    });
});

// ═══════════════════════════════════════════════════════════════
// GATE 3: DEPENDENCY BOUNDARIES — client code doesn't import server-only
// ═══════════════════════════════════════════════════════════════
// Derived from: architecture trust hierarchy (customer app → gateway → DB)
// Catches the CLASS: any client-side code importing server-only modules —
// not just the specific "getSupabaseServerAdmin in cart-drawer" past mistake.

describe('L0-Gate-3: Dependency Boundaries', () => {
    const CLIENT_DIRS = [
        path.join(APPS_DIR, 'JayeoneOS-Customer', 'src'),
        path.join(APPS_DIR, 'JayeoneOS-Native', 'src'),
    ];

    const SERVER_ONLY_IMPORTS = [
        'getSupabaseServerAdmin',
        'ADMIN_SESSION_SECRET',
        'SUPABASE_SERVICE_ROLE_KEY',
        'RAZORPAY_KEY_SECRET',
        'CRON_SECRET',
        'MASTER_OVERRIDE_KEY',
    ];

    test('No client-side code imports server-only functions or secrets', () => {
        const violations: string[] = [];

        for (const clientDir of CLIENT_DIRS) {
            if (!fs.existsSync(clientDir)) continue;

            function scan(dir: string) {
                const entries = fs.readdirSync(dir, { withFileTypes: true });
                for (const entry of entries) {
                    const fullPath = path.join(dir, entry.name);
                    if (entry.isDirectory()) {
                        scan(fullPath);
                    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
                        if (entry.name.includes('.test.') || entry.name.includes('.spec.')) continue;
                        const content = fs.readFileSync(fullPath, 'utf-8');
                        for (const forbidden of SERVER_ONLY_IMPORTS) {
                            if (content.includes(forbidden)) {
                                violations.push(
                                    `${path.relative(REPO_ROOT, fullPath)}: imports '${forbidden}' (server-only)`
                                );
                            }
                        }
                    }
                }
            }
            scan(clientDir);
        }

        expect(violations).toEqual([]);
    });
});

// ═══════════════════════════════════════════════════════════════
// GATE 4: MIGRATION SAFETY — all migrations are idempotent
// ═══════════════════════════════════════════════════════════════
// Derived from: database architecture (every migration must be re-runnable)
// Catches the CLASS: any migration that breaks on re-run —
// not just specific past migration issues.

describe('L0-Gate-4: Migration Safety', () => {
    const migrationsDir = path.join(APPS_DIR, 'os-gateway', 'supabase', 'migrations');

    test('All CREATE TABLE statements use IF NOT EXISTS', () => {
        if (!fs.existsSync(migrationsDir)) return;
        const violations: string[] = [];

        for (const file of fs.readdirSync(migrationsDir)) {
            if (!file.endsWith('.sql')) continue;
            const content = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');

            // Find CREATE TABLE without IF NOT EXISTS
            const matches = content.match(/CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS)\w+/gi);
            if (matches) {
                violations.push(`${file}: ${matches.length} CREATE TABLE without IF NOT EXISTS`);
            }
        }

        expect(violations).toEqual([]);
    });

    test('All ALTER TABLE statements use ADD COLUMN IF NOT EXISTS or IF EXISTS', () => {
        if (!fs.existsSync(migrationsDir)) return;
        const violations: string[] = [];

        for (const file of fs.readdirSync(migrationsDir)) {
            if (!file.endsWith('.sql')) continue;
            const content = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');

            // Find ALTER TABLE ... ADD COLUMN without IF NOT EXISTS
            const matches = content.match(
                /ALTER\s+TABLE\s+\w+\s+ADD\s+COLUMN\s+(?!IF\s+NOT\s+EXISTS)\w+/gi
            );
            if (matches) {
                violations.push(`${file}: ${matches.length} ADD COLUMN without IF NOT EXISTS`);
            }
        }

        expect(violations).toEqual([]);
    });
});

// ═══════════════════════════════════════════════════════════════
// GATE 5: NO DUPLICATE INFRASTRUCTURE — inventory is current
// ═══════════════════════════════════════════════════════════════
// Derived from: codebase inventory system (Move 0)
// Catches the CLASS: any new table/route/bucket that duplicates existing —
// not just the specific "farm_clips vs harvest_logs" past mistake.

describe('L0-Gate-5: No Duplicate Infrastructure', () => {
    test('CODEBASE_INVENTORY.md exists and is recent', () => {
        const inventoryPath = path.join(REPO_ROOT, '.agents', 'CODEBASE_INVENTORY.md');
        expect(fs.existsSync(inventoryPath)).toBe(true);

        const stats = fs.statSync(inventoryPath);
        const ageDays = (Date.now() - stats.mtime.getTime()) / (1000 * 60 * 60 * 24);
        expect(ageDays).toBeLessThan(7);
        expect(stats.size).toBeGreaterThan(1000);
    });

    test('No SQL migration creates a table that already exists in another migration', () => {
        const migrationsDir = path.join(APPS_DIR, 'os-gateway', 'supabase', 'migrations');
        if (!fs.existsSync(migrationsDir)) return;

        const tableToMigrations: Record<string, string[]> = {};
        const duplicates: string[] = [];

        for (const file of fs.readdirSync(migrationsDir)) {
            if (!file.endsWith('.sql')) continue;
            let content = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
            // r165 (D9 full-suite surfacing): strip comments first — the old
            // scanner matched "CREATE TABLE IF NOT EXISTS / DROP-CREATE" inside
            // a header comment and, via regex backtracking, registered a
            // phantom table named "if". Comments are not schema.
            content = content.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
            const matches = content.matchAll(/CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?(?:[a-zA-Z_][a-zA-Z0-9_]*\.)?([a-zA-Z_][a-zA-Z0-9_]*)/gi);

            for (const match of matches) {
                const isIdempotent = !!match[1];
                const tableName = match[2].toLowerCase();
                // Idempotent re-provisioning (CREATE TABLE IF NOT EXISTS) is
                // a deliberate pattern in this repo (e.g. ui_strings provision
                // on top of the original DDL): a no-op when the table exists.
                // Plain CREATE TABLE duplication is the dangerous class — the
                // second migration hard-fails at apply time — so only that
                // class is gated.
                if (isIdempotent) continue;
                if (!tableToMigrations[tableName]) {
                    tableToMigrations[tableName] = [];
                }
                tableToMigrations[tableName].push(file);
            }
        }

        for (const [table, files] of Object.entries(tableToMigrations)) {
            if (files.length > 1) {
                duplicates.push(`${table}: created in ${files.join(', ')}`);
            }
        }

        expect(duplicates).toEqual([]);
    });
});

// ═══════════════════════════════════════════════════════════════
// GATE 10: ADMIN DASHBOARD CUSTOMER JOIN — operator can see who ordered
// ═══════════════════════════════════════════════════════════════
// Graduates Feature v9 #1 (orders-dashboard missing customer join).
// Catches the CLASS: any admin dashboard that lists orders MUST join
// the customers table — otherwise the operator can't see who placed
// the order, can't call them, can't WhatsApp them, can't route-plan.
// The original bug (2026-07-18) was: `select('*')` from `orders` only.
//
// 🔧 v9 #1: This gate scans all admin dashboard .tsx files that query
// the `orders` table and asserts the query includes a `customers(...)`
// join. Without this, the brother's "Notify Customer" buttons copy to
// clipboard with no phone number.

describe('L0-Gate-10: Admin Dashboard Customer Join', () => {
    const ADMIN_DASHBOARD_DIRS = [
        path.join(APPS_DIR, 'os-gateway', 'src', 'app', 'admin'),
    ];

    test('Every admin dashboard that queries the orders table joins customers', () => {
        const violations: string[] = [];

        for (const dir of ADMIN_DASHBOARD_DIRS) {
            if (!fs.existsSync(dir)) continue;

            function scan(d: string) {
                const entries = fs.readdirSync(d, { withFileTypes: true });
                for (const entry of entries) {
                    const fullPath = path.join(d, entry.name);
                    if (entry.isDirectory()) {
                        scan(fullPath);
                    } else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) {
                        if (entry.name.includes('.test.') || entry.name.includes('.spec.')) continue;
                        const rawContent = fs.readFileSync(fullPath, 'utf-8');
                        const content = rawContent
                            .replace(/\/\*[\s\S]*?\*\//g, '')
                            .replace(/\/\/.*$/gm, '');

                        // Detect: file queries the `orders` table via Supabase
                        // We only care about SELECT queries (read paths) — UPDATEs
                        // and INSERTs don't need a customers join.
                        const hasOrdersSelect = /\.from\(['"`]orders['"`]\)[\s\S]*?\.select\(/.test(content) ||
                                                 /\.from\(['"`]orders['"`]\)\s*\.select\(/.test(content);
                        if (!hasOrdersSelect) continue;

                        // Detect: file is a dashboard/component (not a route.ts API)
                        // — route.ts files use server-side admin client, dashboards
                        // use browser client which depends on RLS.
                        const isDashboard = entry.name.endsWith('.tsx') ||
                                            /use client|useState|useEffect/.test(content);
                        if (!isDashboard) continue;

                        // Check: query includes a customers join.
                        // Match both `customers (` and `customers(` (PostgREST join syntax).
                        const hasCustomersJoin = /customers\s*\(/.test(content);
                        if (!hasCustomersJoin) {
                            violations.push(
                                `${path.relative(REPO_ROOT, fullPath)}: SELECTs from orders ` +
                                `but does not join customers — operator can't see who ordered`
                            );
                        }
                    }
                }
            }
            scan(dir);
        }

        expect(violations).toEqual([]);
    });
});

describe('L0-Gate-17: Platform Expense Mutation Safety', () => {
    test('Every route that mutates platform_expenses must verify admin auth and validate amount > 0 if inserting/updating', () => {
        const violations: string[] = [];
        const apiDir = path.join(APPS_DIR, 'os-gateway', 'src', 'app', 'api');

        function scan(d: string) {
            if (!fs.existsSync(d)) return;
            const entries = fs.readdirSync(d, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(d, entry.name);
                if (entry.isDirectory()) {
                    scan(fullPath);
                } else if (entry.name === 'route.ts') {
                    const content = fs.readFileSync(fullPath, 'utf-8');
                    if (/\.from\(['"`]platform_expenses['"`]\)/.test(content)) {
                        const hasMutate = /\.(insert|update|delete|upsert)\(/.test(content);
                        if (hasMutate) {
                            const hasAdminGuard = /verifyAdminSession|requireAdminSession|signAdminSession/.test(content);
                            if (!hasAdminGuard) {
                                violations.push(`${path.relative(REPO_ROOT, fullPath)} mutates platform_expenses without admin verification`);
                            }
                            const hasInsertOrUpdate = /\.(insert|update|upsert)\(/.test(content);
                            if (hasInsertOrUpdate) {
                                const hasAmountCheck = /amount\s*[><=]|\bisNaN\(|\bnumAmount\s*[><=]|\bNumber\(amount\)/.test(content);
                                if (!hasAmountCheck) {
                                    violations.push(`${path.relative(REPO_ROOT, fullPath)} inserts/updates platform_expenses without amount validation`);
                                }
                            }
                        }
                    }
                }
            }
        }
        scan(apiDir);
        expect(violations).toEqual([]);
    });
});
