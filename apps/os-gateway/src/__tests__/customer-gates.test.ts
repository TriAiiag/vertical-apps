/**
 * L0-Gate-18: Customer Mutation Safety (Phase 0 #2)
 *
 * Every route that mutates the `customers` table MUST:
 *   1. Call verifyAdminSession (admin-only)
 *   2. Validate phone via normalizePhone (no raw phone inserts)
 *
 * Catches the CLASS: any future route that creates/updates/deletes
 * customers without admin auth + phone normalization will fail CI.
 *
 * Why separate from architecture-gates.test.ts:
 *   The main gates file is on the remote (v9 work). This file is
 *   self-contained so it can be committed independently and merged
 *   without conflict. When the branches converge, both gate files
 *   coexist.
 */

import * as fs from 'fs';
import * as path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const APPS_DIR = path.join(REPO_ROOT, 'apps');

describe('L0-Gate-18: Customer Mutation Safety', () => {
    const apiDir = path.join(APPS_DIR, 'os-gateway', 'src', 'app', 'api');

    test('Every route that mutates customers table must verify admin session', () => {
        const violations: string[] = [];

        function scan(d: string) {
            if (!fs.existsSync(d)) return;
            const entries = fs.readdirSync(d, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(d, entry.name);
                if (entry.isDirectory()) {
                    scan(fullPath);
                } else if (entry.name === 'route.ts') {
                    const content = fs.readFileSync(fullPath, 'utf-8');
                    // Detect: file directly chains a mutation to .from('customers').
                    // Require .from('customers') to be chained (within ~120 chars)
                    // to .insert/.update/.delete/.upsert so that routes which only
                    // SELECT from customers (e.g. IDOR ownership lookups) are not
                    // flagged. This is tighter than a path-based exclusion which
                    // could whitelist a real bypass via a crafted route path name.
                    const hasCustMutation = /\.from\(['"`]customers['"`]\)[\s\S]{0,120}?\.(insert|update|delete|upsert)\(/.test(content);
                    if (hasCustMutation) {
                        const hasAdminGuard = /verifyAdminSession|requireAdminSession|requireCronSecret/.test(content);
                        if (!hasAdminGuard) {
                            violations.push(
                                `${path.relative(REPO_ROOT, fullPath)} mutates customers without admin verification`
                            );
                        }
                    }
                }
            }
        }
        scan(apiDir);
        expect(violations).toEqual([]);
    });

    test('Every route that inserts customers must use normalizePhone', () => {
        const violations: string[] = [];

        function scan(d: string) {
            if (!fs.existsSync(d)) return;
            const entries = fs.readdirSync(d, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(d, entry.name);
                if (entry.isDirectory()) {
                    scan(fullPath);
                } else if (entry.name === 'route.ts') {
                    const content = fs.readFileSync(fullPath, 'utf-8');
                    // Detect: file inserts into customers table
                    if (/\.from\(['"`]customers['"`]\).*\.insert\(/.test(content) ||
                        /\.insert\(.*\.from\(['"`]customers['"`]\)/.test(content)) {
                        // Must import + use normalizePhone
                        const hasNormalizeImport = /from.*phone-normalizer/.test(content);
                        const hasNormalizeCall = /normalizePhone\(/.test(content);
                        if (!hasNormalizeImport || !hasNormalizeCall) {
                            violations.push(
                                `${path.relative(REPO_ROOT, fullPath)} inserts into customers ` +
                                `without normalizePhone — allows duplicate phones with different formats`
                            );
                        }
                    }
                }
            }
        }
        scan(apiDir);
        expect(violations).toEqual([]);
    });
});
