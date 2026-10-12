/**
 * M-5 tripwires T2 + T3 + N3 (issue #51) — service-worker hardening and
 * offline split-brain guards. Source-assertion idiom per
 * phase0-calibration.test.ts: the shipped files ARE the contract.
 *
 *   T2(a)  Offline code-path: cart-drawer.tsx must make the checkout fetch
 *          unreachable when offline — both the handlePlaceOrder early
 *          return AND the disabled button.
 *   T2(b)  Mutation census (N1 discipline): routes are discovered
 *          MECHANICALLY (every route.ts exporting a non-GET handler) —
 *          not keyword-guessed — and the 12 known money routes are pinned
 *          as named cases so a broken scan cannot silently zero out
 *          coverage. NONE of the census routes may appear in the SW's
 *          cache allowlist, and the allowlist may hold ONLY
 *          /api/public/products.
 *   T3     SW contract: GET-only guard, single-entry allowlist, staleness
 *          header, push + notificationclick handlers.
 *   N3     Geofence contract: GHOST_PULSE_INIT + CHECK_GEOFENCE survive
 *          the consolidation (sw-geo.js was deleted and absorbed).
 */

import fs from 'fs';
import path from 'path';

const GATEWAY_ROOT = path.join(__dirname, '../../..');
const SW_PATH = path.join(GATEWAY_ROOT, 'public/sw.js');
const CART_DRAWER_PATH = path.join(GATEWAY_ROOT, 'src/app/store/cart-drawer.tsx');
const API_ROOT = path.join(GATEWAY_ROOT, 'src/app/api');

const SW = fs.readFileSync(SW_PATH, 'utf8');
const CART = fs.readFileSync(CART_DRAWER_PATH, 'utf8');
const SW_REG_PATH = path.join(GATEWAY_ROOT, 'src/components/layout/sw-registration.tsx');
const SW_REG = fs.readFileSync(SW_REG_PATH, 'utf8');

/* ------------------------------------------------------------------ */
/* T2(b) — mechanical mutation-route census                            */
/* ------------------------------------------------------------------ */

/** Recursively finds every route.ts under the api root. */
function findRouteFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...findRouteFiles(full));
        else if (entry.isFile() && entry.name === 'route.ts') out.push(full);
    }
    return out;
}

/** True when the route file exports a non-GET handler (the mutation side). */
function exportsNonGetHandler(src: string): boolean {
    return /export\s+(async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/.test(src)
        || /export\s+const\s+(POST|PUT|PATCH|DELETE)\s*=/.test(src);
}

/** file path -> client route string, e.g. .../api/orders/[id]/cancel -> /api/orders/[id]/cancel */
function routePathOf(file: string): string {
    const idx = file.indexOf(path.join('src', 'app', 'api'));
    const rel = file.slice(idx + path.join('src', 'app').length).replace(/\\/g, '/');
    return rel.replace(/\/route\.ts$/, '');
}

const allRouteFiles = findRouteFiles(API_ROOT);
const mutationRoutes = allRouteFiles
    .filter(f => exportsNonGetHandler(fs.readFileSync(f, 'utf8')))
    .map(routePathOf)
    .sort();

/**
 * The debate-approved money-mutation census (Round 3, 12 routes) — plus
 * /api/cron/release-escrow, which this guard itself flagged on first run
 * (it inserts payouts rows = a money mutation the Round 3 list missed),
 * and /api/cron/payout-digest (A1, issue #55: SELECTs payouts + writes
 * payout_digest_log claim rows via POST-exporting route).
 * /api/cron/activate-payout-upi mutates money VIA GET (verb-disobedient)
 * and is therefore asserted in its own named list below, not here.
 */
const KNOWN_MONEY_ROUTES = [
    '/api/admin/orders/[id]/mark-cod-collected',
    '/api/admin/orders/[id]/refund',
    '/api/admin/orders/[id]/status',
    '/api/admin/orders/[id]/undo-cod-collected',
    '/api/admin/payouts/[id]/review',
    '/api/coupons/apply',
    '/api/cron/payout',
    '/api/cron/payout-digest',
    '/api/cron/payout-reconciliation',
    '/api/cron/release-escrow',
    '/api/farmer/payout-setup',
    '/api/orders/[id]/cancel',
    '/api/orders/checkout',
    '/api/orders/payment-verify',
];

/** Money routes that mutate via GET (verb-disobedient) — SW-relevant too. */
const KNOWN_GET_MONEY_ROUTES = [
    '/api/cron/activate-payout-upi',
];

describe('T2(b) — mechanical mutation census vs SW allowlist', () => {
    it('the census is mechanical and non-empty (scan machinery works)', () => {
        expect(allRouteFiles.length).toBeGreaterThan(50); // sanity: full tree walked
        expect(mutationRoutes.length).toBeGreaterThan(20); // sanity: scan finds real mutations
    });

    it('every known money route is discovered by the mechanical scan', () => {
        // N1: the named subset pins coverage so a broken scanner cannot
        // silently return [] and make the "no overlap" assertions vacuous.
        for (const route of KNOWN_MONEY_ROUTES) {
            expect(mutationRoutes).toContain(route);
        }
    });

    it('new money-flavored routes are flagged for census review (N1 evolution guard)', () => {
        // Money-shaped route names the scan finds that the named census
        // does not yet cover — this FAILS when someone adds e.g.
        // /api/cron/payout-manual, forcing a census update. Keywords here
        // are the alarm, not the gate: the gate above is mechanical.
        const moneyFlavored = mutationRoutes.filter(r =>
            /payout|refund|checkout|payment|escrow|withdraw|cod-collected|wallet|ledger|transfer/i.test(r)
        );
        const unlisted = moneyFlavored.filter(r =>
            !KNOWN_MONEY_ROUTES.includes(r) && !KNOWN_GET_MONEY_ROUTES.includes(r)
        );
        expect(unlisted).toEqual([]);
    });

    it('verb-disobedient GET money routes are also absent from the SW allowlist', () => {
        const allowlistMatch = SW.match(/CACHED_API_ALLOWLIST\s*=\s*\[([^\]]*)\]/);
        const allowlistBody = allowlistMatch![1];
        for (const route of KNOWN_GET_MONEY_ROUTES) {
            expect(allowlistBody).not.toContain(route);
        }
    });

    it('NO mutation route appears in the SW cache allowlist', () => {
        const allowlistMatch = SW.match(/CACHED_API_ALLOWLIST\s*=\s*\[([^\]]*)\]/);
        expect(allowlistMatch).not.toBeNull();
        const allowlistBody = allowlistMatch![1];

        for (const route of mutationRoutes) {
            expect(allowlistBody).not.toContain(route);
        }
    });

    it('the SW allowlist contains EXACTLY /api/public/products', () => {
        const allowlistMatch = SW.match(/CACHED_API_ALLOWLIST\s*=\s*\[([^\]]*)\]/);
        const entries = allowlistMatch![1]
            .split(',')
            .map(s => s.trim().replace(/^['"]|['"]$/g, ''))
            .filter(Boolean);
        expect(entries).toEqual(['/api/public/products']);
    });
});

/* ------------------------------------------------------------------ */
/* T2(a) — offline code-path guard in cart-drawer                      */
/* ------------------------------------------------------------------ */

describe('T2(a) — checkout unreachable while offline (cart-drawer.tsx)', () => {
    it('handlePlaceOrder early-returns when offline', () => {
        expect(CART).toMatch(/if\s*\(!isOnline\)\s*\{\s*setFormError\([^)]*offline[^)]*\)\s*;\s*return\s+false\s*;\s*\}/i);
    });

    it('the Place Order button is disabled while offline', () => {
        expect(CART).toContain('disabled={isCheckingOut || !isOnline}');
    });

    it('the drawer consumes the online-status hook', () => {
        expect(CART).toMatch(/useOnlineStatus\(\)/);
    });
});

/* ------------------------------------------------------------------ */
/* T3 — SW hardening contract                                          */
/* ------------------------------------------------------------------ */

describe('T3 — consolidated sw.js hardening', () => {
    it('hard GET-only method guard before any caching decision', () => {
        expect(SW).toMatch(/request\.method\s*!==\s*'GET'/);
    });

    it('same-origin check before caching', () => {
        expect(SW).toMatch(/url\.origin\s*!==\s*self\.location\.origin/);
    });

    it('staleness header stamped on cached responses (x-sw-cache)', () => {
        expect(SW).toMatch(/headers\.set\('x-sw-cache',\s*'stale'\)/);
    });

    it('raw push handler present (no firebase importScripts — offline-safe)', () => {
        expect(SW).toMatch(/addEventListener\('push'/);
        expect(SW).toMatch(/showNotification\(/);
        expect(SW).not.toMatch(/importScripts\(/);
    });

    it('notificationclick focuses or opens the app', () => {
        expect(SW).toMatch(/addEventListener\('notificationclick'/);
        expect(SW).toMatch(/openWindow\(/);
    });

    it('deep links from push payloads are VALIDATED (M-5b STRIDE fix — no open redirect)', () => {
        // Path-only links; protocol-relative '//evil.com' and absolute URLs
        // are rejected BEFORE any navigate()/openWindow() call.
        expect(SW).toMatch(/function isSafeDeepLink/);
        expect(SW).toMatch(/link\.startsWith\('\/'\)\s*&&\s*!link\.startsWith\('\/\/'\)/);
        // The payload link is routed through the validator, never used raw.
        expect(SW).toMatch(/isSafeDeepLink\(rawLink\)/);
    });

    it('the backslash bypass is closed (M-5b adversarial self-review catch)', () => {
        // WHATWG URL parsing turns '/\evil.com' into 'https://evil.com' —
        // the validator must reject ANY backslash in the link.
        expect(SW).toMatch(/!link\.includes\('\\\\'\)/);
    });

    it('the WHATWG whitespace bypass is closed (#61 hotfix — \\t \\n \\r rejected before any check)', () => {
        // WHATWG URL parsing STRIPS tab/newline/CR before resolution: the
        // raw string '/\n/evil.com' passes the startsWith('//') string
        // check, but the browser strips and resolves it as the
        // protocol-relative '//evil.com'. Node's URL (same spec) proves
        // the parser-level attack — see the T3b behavioral suite below.
        expect(SW).toMatch(/!\s*\/\[\\t\\n\\r\]\/\.test\(link\)/);
    });

    it('the same-origin parser oracle is in the chain (#61 — future-proof against WHATWG normalization quirks)', () => {
        expect(SW).toMatch(/new URL\(link, self\.location\.href\)/);
        expect(SW).toMatch(/u\.origin === self\.location\.origin/);
        expect(SW).toMatch(/isSameOriginAfterParse\(link\)/);
    });

    it('notificationclick honors the deep link when the app is already open (F-M2)', () => {
        expect(SW).toMatch(/client\.navigate\(deepLink\)/);
        // Feature-detected — older browsers degrade to focus-only.
        expect(SW).toMatch(/typeof client\.navigate === 'function'/);
    });
});

/* ------------------------------------------------------------------ */
/* T3b — #61 hotfix: isSafeDeepLink BEHAVIOR (source-extracted)        */
/* ------------------------------------------------------------------ */

describe('T3b — #61 hotfix: isSafeDeepLink behavior against the WHATWG parser', () => {
    /**
     * Extracts the validator from the SHIPPED sw.js source and runs it
     * against a stubbed SW `self` — the shipped file IS the contract
     * (phase0 idiom); no test-only reimplementation to drift from.
     */
    const extractValidator = () => {
        const grab = (name: string) => {
            const m = SW.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n\\}`));
            expect(m).toBeTruthy();
            return m![0];
        };
        const factory = new Function(
            'self',
            `${grab('isSameOriginAfterParse')}\n${grab('isSafeDeepLink')}\nreturn isSafeDeepLink;`
        );
        return factory({
            location: { href: 'https://app.example.com/sw.js', origin: 'https://app.example.com' },
        }) as (link: unknown) => boolean;
    };

    it('the parser-level attack is REAL (falsifier — Node implements the same WHATWG spec)', () => {
        expect(new URL('/\n/evil.com', 'https://good.com').href).toBe('https://evil.com/');
        expect(new URL('/\t/evil.com', 'https://good.com').href).toBe('https://evil.com/');
        expect(new URL('/\r/evil.com', 'https://good.com').href).toBe('https://evil.com/');
        // Scope exactness: vertical tab is NOT in the stripped class —
        // it percent-encodes and stays same-origin (a harmless 404 path,
        // never an attacker origin).
        expect(new URL('/\v/evil.com', 'https://good.com').href).toBe('https://good.com/%0B/evil.com');
    });

    it('rejects every whitespace bypass payload', () => {
        const isSafe = extractValidator();
        expect(isSafe('/\n/evil.com')).toBe(false);
        expect(isSafe('/\t/evil.com')).toBe(false);
        expect(isSafe('/\r/evil.com')).toBe(false);
        // Even a benign destination: raw control whitespace = reject
        // (fail-closed — we do not "helpfully" strip and navigate).
        expect(isSafe('/\n/account')).toBe(false);
    });

    it('accepts legitimate same-origin deep links (path, query, hash)', () => {
        const isSafe = extractValidator();
        expect(isSafe('/account')).toBe(true);
        expect(isSafe('/track/00000000-0000-0000-0000-000000000001')).toBe(true);
        expect(isSafe('/store?q=2#results')).toBe(true);
    });

    it('still rejects the full M-5b + #61 adversarial corpus', () => {
        const isSafe = extractValidator();
        expect(isSafe('//evil.com')).toBe(false);            // protocol-relative
        expect(isSafe('/\\evil.com')).toBe(false);            // backslash normalization
        expect(isSafe('https://evil.com')).toBe(false);       // absolute URL
        expect(isSafe('/')).toBe(false);                      // bare slash
        expect(isSafe('')).toBe(false);
        expect(isSafe(123 as unknown as string)).toBe(false); // non-string
        expect(isSafe(null as unknown as string)).toBe(false);
    });
});

/* ------------------------------------------------------------------ */
/* N3 — geofencing REMOVED (Truth Pass, issue #103)                    */
/*                                                                      */
/* The tripwire is INVERTED. The original N3 pinned the geofence        */
/* contract (GHOST_PULSE_INIT broadcast + CHECK_GEOFENCE handler) as    */
/* preserved behavior. The unified P0 Truth Pass removed that contract  */
/* on consensus (issue #103, Antigravity 6099051095 P3 acceptance):     */
/* the SW grabbed the client's location with no user gesture and no     */
/* error callback, then fired a fabricated "Pulse Alert! ... Fresh 5x   */
/* Nutrient Spinach" notification near hardcoded "Narpala" hubs. This   */
/* suite now pins the ABSENCE of that contract so it cannot regress.    */
/* ------------------------------------------------------------------ */

describe('N3 — geolocation/geofencing contract stays REMOVED (truth pass)', () => {
    it('no GHOST_PULSE_INIT broadcast in the SW', () => {
        expect(SW).not.toContain("GHOST_PULSE_INIT");
    });

    it('no CHECK_GEOFENCE handler in the SW', () => {
        expect(SW).not.toContain("CHECK_GEOFENCE");
    });

    it('no hardcoded NARPAL hub geofence in the SW', () => {
        expect(SW).not.toContain("NARPAL_HUBS");
    });

    it('no fabricated Pulse Alert notification in the SW', () => {
        expect(SW).not.toContain("Pulse Alert");
    });

    it('sw-geo.js is gone (single root SW — C2)', () => {
        expect(fs.existsSync(path.join(GATEWAY_ROOT, 'public/sw-geo.js'))).toBe(false);
    });

    it('sw-registration registers the consolidated /sw.js (C1)', () => {
        const reg = fs.readFileSync(
            path.join(GATEWAY_ROOT, 'src/components/layout/sw-registration.tsx'),
            'utf8'
        );
        expect(reg).toMatch(/register\('\/sw\.js'\)/);
        // C1's real content: no code path registers the deleted sw-geo.js.
        expect(reg).not.toMatch(/register\('\/sw-geo\.js'\)/);
        // Truth pass: the client-side geolocation grab on SW broadcast is
        // gone. We strip comments first so the tripwire pins EXECUTABLE code,
        // not documentation that mentions the old API.
        const regCode = reg
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/^\s*\/\/.*$/gm, '');
        expect(regCode).not.toContain("'GHOST_PULSE_INIT'");
        expect(regCode).not.toMatch(/navigator\.geolocation\.getCurrentPosition/);
    });
});

/* ------------------------------------------------------------------ */
/* A2 — enrollment pill is session-aware (M-5b)                       */
/* ------------------------------------------------------------------ */

describe('A2 — the enable-push pill renders only for authenticated users', () => {
    it('pill visibility requires a local supabase session', () => {
        expect(SW_REG).toMatch(/getSupabaseBrowserClient\(\)\.auth\.getSession\(/);
        expect(SW_REG).toMatch(/if \(data\.session\) setShowEnablePill\(true\)/);
    });

    it('no session surface means no pill (safe default)', () => {
        // The session check fails closed: catch() must NOT show the pill.
        expect(SW_REG).not.toMatch(/catch\(\(\) => \{ setShowEnablePill\(true\) \}\)/);
    });
});
