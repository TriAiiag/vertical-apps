// =====================================================================
// WO-IC-001 FINAL (T4) — app-side architecture containment (T-C4
// no-buyer-auto-claim; unauthorized-turnover writer census).
// Authority: #145/7196510756 (W5/W7), #145/7198295045.
//
// These are source-contract tests: they read the live tree and fail if
// any application lane reintroduces a forbidden write shape. They are
// deliberately conservative (string-level) and pin the exact lanes.
// =====================================================================

import * as fs from "fs";
import * as path from "path";

const APP_ROOT = path.join(__dirname, "..", "..", "app");

function collectFiles(dir: string, exts: string[], acc: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) collectFiles(full, exts, acc);
        else if (exts.some((e) => entry.name.endsWith(e))) acc.push(full);
    }
    return acc;
}

function relative(files: string[]): string[] {
    return files.map((f) => path.relative(APP_ROOT, f).split(path.sep).join("/"));
}

function read(p: string): string {
    return fs.readFileSync(p, "utf-8");
}

describe("T-C4 app-side: no buyer auto-claim writers", () => {
    it("no app code writes customers.user_id (phone-based auto-claim is dead; the trigger is inert)", () => {
        const offenders: string[] = [];
        for (const file of collectFiles(APP_ROOT, [".ts", ".tsx"])) {
            const src = read(file);
            const touchesCustomers = /from\((['"])customers\1\)/.test(src);
            if (!touchesCustomers) continue;
            // Any update payload containing user_id on the customers table.
            if (/\.update\(\s*\{[^}]*user_id/s.test(src)) {
                offenders.push(path.relative(APP_ROOT, file));
            }
        }
        expect(offenders).toEqual([]);
    });

    it("the legacy farmer auto-bind is gone from the onboard lane", () => {
        const src = read(path.join(APP_ROOT, "api", "onboard", "route.ts"));
        expect(src).not.toMatch(/update\(\s*\{\s*user_id\s*:\s*userId\s*\}/s);
        expect(src).toMatch(/NO LEGACY BIND/);
    });

    it("no app code recreates the on_customer_profile_created trigger or calls link_customer_to_auth", () => {
        const offenders: string[] = [];
        for (const file of collectFiles(APP_ROOT, [".ts", ".tsx"])) {
            const src = read(file);
            if (/on_customer_profile_created|link_customer_to_auth/.test(src)) {
                offenders.push(path.relative(APP_ROOT, file));
            }
        }
        expect(offenders).toEqual([]);
    });
});

describe("unauthorized-turnover writer census (settlement-only authority)", () => {
    it("no application lane table-updates cumulative_turnover (only the settle_payout_tcs RPC may move it)", () => {
        const offenders: string[] = [];
        for (const file of collectFiles(APP_ROOT, [".ts", ".tsx"])) {
            const src = read(file);
            const touchesFarmers = /from\((['"])farmers\1\)/.test(src);
            if (!touchesFarmers) continue;
            // An update payload that sets cumulative_turnover directly.
            if (/\.update\(\s*\{[^}]*cumulative_turnover/s.test(src)) {
                offenders.push(path.relative(APP_ROOT, file));
            }
        }
        expect(offenders).toEqual([]);
    });

    it("the settlement cron lane calls the RPC (never a table update) for turnover", () => {
        const src = read(path.join(APP_ROOT, "api", "cron", "payout", "route.ts"));
        expect(src).toMatch(/settle_payout_tcs/);
        expect(src).not.toMatch(/\.update\(\s*\{[^}]*cumulative_turnover/s);
    });
});

describe("classification authority census (M-R is owner-only)", () => {
    it("no HTTP lane invokes admin_reclassify_provenance", () => {
        const offenders: string[] = [];
        for (const file of collectFiles(APP_ROOT, [".ts", ".tsx"])) {
            const src = read(file);
            if (/admin_reclassify_provenance/.test(src)) {
                offenders.push(path.relative(APP_ROOT, file));
            }
        }
        expect(offenders).toEqual([]);
    });

    it("no HTTP lane invokes grant_farmer_role except the onboard server lane", () => {
        const offenders: string[] = [];
        for (const file of collectFiles(APP_ROOT, [".ts", ".tsx"])) {
            // Strip line comments: documentation mentions are fine, calls are not.
            const src = read(file).replace(/^\s*\/\/.*$/gm, "");
            if (/grant_farmer_role/.test(src)) {
                offenders.push(path.relative(APP_ROOT, file));
            }
        }
        expect(offenders.sort()).toEqual(["api/onboard/route.ts"]);
    });

    it("browser pages perform zero direct farmers-table writes (admin lane moved server-side)", () => {
        const offenders: string[] = [];
        for (const file of collectFiles(path.join(APP_ROOT, "admin"), [".tsx"])) {
            const src = read(file);
            // A client component writing the farmers table through the
            // browser client (storage calls are fine).
            if (/getSupabaseBrowserClient\(\)/.test(src) && /from\((['"])farmers\1\)/.test(src) && /\.update\(/.test(src)) {
                offenders.push(path.relative(APP_ROOT, file));
            }
        }
        expect(offenders).toEqual([]);
    });
});
