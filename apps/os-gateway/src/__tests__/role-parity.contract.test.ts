/**
 * Role-parity contract test (F22 guard, Brief 1 Option A on #74).
 *
 * F22 was a split-brain between the WRITE side of login (otp/verify, which
 * upserted `user_roles` — a phantom table no migration creates) and the READ
 * side of every role-gated route (with-auth.ts / route-guards.ts, which read
 * `profiles.role`). The fix made `profiles.role` the single authority.
 *
 * This test pins that contract at the source level so the split can never
 * reopen silently: if someone re-introduces a user_roles write, or repoints
 * the guards at another authority, this fails before review.
 */
import * as fs from 'fs';
import * as path from 'path';

const read = (rel: string) =>
    fs.readFileSync(path.join(__dirname, rel), 'utf8');

const VERIFY_ROUTE = read('../app/api/auth/otp/verify/route.ts');
const WITH_AUTH = read('../lib/security/with-auth.ts');
const ROUTE_GUARDS = read('../lib/security/route-guards.ts');

describe('Role authority parity contract (F22 + WO-IC-001 T4)', () => {
    // WO-IC-001 FINAL (#145/7196510756 W3): otp/verify performs ZERO
    // role/identity writes. profiles.role transitions happen exclusively
    // through the restricted grant_farmer_role definer (J2); the login
    // route can no longer mint roles from a caller-supplied body value.
    it('otp/verify performs no role provisioning of any kind', () => {
        expect(VERIFY_ROUTE).not.toContain(`from('profiles').upsert`);
        expect(VERIFY_ROUTE).not.toContain(`from('profiles')`);
        expect(VERIFY_ROUTE).not.toContain(`from('farmers').upsert`);
        expect(VERIFY_ROUTE).not.toMatch(/role:\s*targetRole/);
    });

    it('otp/verify no longer writes the phantom user_roles table', () => {
        expect(VERIFY_ROUTE).not.toContain(`from('user_roles')`);
    });

    it('with-auth.ts reads profiles.role (the same authority)', () => {
        expect(WITH_AUTH).toContain(`from('profiles')`);
        expect(WITH_AUTH).toMatch(/select\(['"]role['"]\)/);
    });

    it('route-guards.ts requireRole reads profiles.role (the same authority)', () => {
        expect(ROUTE_GUARDS).toMatch(/requireRole[\s\S]*?from\('profiles'\)[\s\S]*?select\('role'\)/);
    });

    it('no gateway source outside the guards/verify references user_roles (excluding tests)', () => {
        const srcRoot = path.join(__dirname, '..');
        const walk = (dir: string): string[] =>
            fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
                const p = path.join(dir, e.name);
                if (e.isDirectory()) {
                    if (e.name === '__tests__' || e.name === 'node_modules') return [];
                    return walk(p);
                }
                return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
            });
        const offenders = walk(srcRoot).filter(
            (p) => fs.readFileSync(p, 'utf8').includes('user_roles')
        );
        expect(offenders).toEqual([]);
    });
});
