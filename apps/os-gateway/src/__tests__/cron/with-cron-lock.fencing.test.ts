/**
 * WO-CRON-FENCE-002 — owner-token-safe cron lock release (RED-FIRST).
 *
 * The mandatory falsification matrix in issue #160 §3, against the fencing
 * contract:
 *   1. Two ordinary independent acquisitions use different owner tokens.
 *   2. Runner A acquires token A; A's lease expires; runner B acquires token B.
 *   3. A then releases: the compare-and-delete must NOT delete B's lock.
 *   4. Runner C attempts acquisition while B owns the key: C must be denied
 *      and its handler must not run.
 *   5. B releases with token B: B's lock is deleted.
 *   6. A release after the key has expired and no replacement exists is safe
 *      and does not delete any newly created key.
 *   7. Compare-and-delete command rejection/timeout preserves the completed
 *      handler result and surfaces release uncertainty; no rerun.
 *   8. Handler failure remains the primary error if release also fails.
 *   9. Existing acquisition failure, lock-busy, completed and
 *      completed-release-uncertain contract semantics remain green.
 *  10. Deterministic THREE-runner (A/B/C) overlap scenario — not only a
 *      two-runner mock.
 *
 * EVIDENCE LABEL (issue #160 §3, final bullet): the Redis boundary here is a
 * DETERMINISTIC FAKE behind `Redis.fromEnv` (values + expiry + a faithful
 * compare-and-delete `eval`). This is MOCKED evidence — no live Redis
 * integration is claimed or exercised.
 *
 * RED-FIRST: items 1, 3, 5, 6, 7, 8 and 10 FAIL against the pre-fencing
 * helper at `dde141c` (constant lock value `'1'` + unconditional `del`).
 */

type Entry = { value: string; expiresAt: number };

const BASE_NOW = 1_700_000_000_000; // fixed epoch ms; advanced only via __advanceMs

/**
 * ONE fake instance for the whole suite (withCronLock caches its client in a
 * module-level `_redis`, so the object identity behind `Redis.fromEnv()` must
 * never change mid-suite — the repo's established S2 shared-fake pattern).
 * `__reset()` restores a pristine store/clock between tests.
 */
const fakeRedis = (() => {
    const store = new Map<string, Entry>();
    let now = BASE_NOW;
    const set = jest.fn();
    const del = jest.fn();
    const evalCmd = jest.fn();

    const installDefaults = () => {
        set.mockImplementation(
            (key: string, value: string, opts?: { nx?: boolean; ex?: number }) => {
                const held = store.has(key) && (store.get(key) as Entry).expiresAt > now;
                if (opts?.nx && held) return Promise.resolve(false);
                store.set(key, { value, expiresAt: now + (opts?.ex ?? 0) * 1000 });
                return Promise.resolve(true);
            }
        );
        del.mockImplementation((key: string) => {
            store.delete(key);
            return Promise.resolve(true);
        });
        // Implements the SAME semantics as the production Lua script:
        //   stored value == token  → DEL the key, return  1 (owned & deleted)
        //   stored value != token  →           return -1 (superseded — DO NOT delete)
        //   key absent             →           return  0 (expired / no replacement)
        evalCmd.mockImplementation((_script: string, keys: string[], args: string[]) => {
            const key = keys[0];
            const token = args[0];
            const cur = store.get(key);
            if (cur && cur.expiresAt <= now) {
                store.delete(key); // lazy expiry, exactly like Redis
            }
            const live = store.get(key);
            if (live && live.value === token) {
                store.delete(key);
                return Promise.resolve(1);
            }
            if (live) return Promise.resolve(-1);
            return Promise.resolve(0);
        });
    };

    installDefaults();
    return {
        set,
        del,
        eval: evalCmd,
        __store: store,
        __advanceMs: (ms: number) => {
            now += ms;
        },
        __reset: () => {
            store.clear();
            now = BASE_NOW;
            set.mockReset();
            del.mockReset();
            evalCmd.mockReset();
            installDefaults();
        },
    };
})();

jest.mock('@upstash/redis', () => ({
    Redis: { fromEnv: () => fakeRedis },
}));

import { withCronLock } from '../../lib/cron/with-cron-lock';
import { captureMessage } from '@sentry/nextjs';

const LOCK_KEY = 'cron_lock:cron:money';
const HEX32 = /^[0-9a-f]{32}$/;

/** Read the owner token the helper stored for the most recent acquisition. */
function storedTokens(): string[] {
    return fakeRedis.set.mock.calls.map((c) => c[1] as string);
}

describe('WO-CRON-FENCE-002 — owner-token-safe release (issue #160 §3 matrix)', () => {
    let warnSpy: jest.SpyInstance;

    beforeEach(() => {
        fakeRedis.__reset();
        warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
        jest.spyOn(console, 'error').mockImplementation(() => {});
        (captureMessage as jest.Mock).mockClear();
    });
    afterEach(() => {
        warnSpy.mockRestore();
        (console.error as jest.Mock).mockRestore();
    });

    // ── 1. distinct owner tokens per acquisition ────────────────────────────
    it('1. two ordinary independent acquisitions use different owner tokens (32-hex)', async () => {
        const rA = await withCronLock('cron:money', 300, () => Promise.resolve('A'));
        const rB = await withCronLock('cron:money', 300, () => Promise.resolve('B'));

        expect(rA).toEqual({ status: 'completed', value: 'A' });
        expect(rB).toEqual({ status: 'completed', value: 'B' });

        const tokens = storedTokens();
        expect(tokens).toHaveLength(2);
        expect(tokens[0]).toMatch(HEX32);
        expect(tokens[1]).toMatch(HEX32);
        expect(tokens[0]).not.toBe(tokens[1]);

        // NX + TTL acquisition semantics preserved, token is the lock VALUE
        const [k, v, opts] = fakeRedis.set.mock.calls[0];
        expect(k).toBe(LOCK_KEY);
        expect(v).toMatch(HEX32);
        expect(opts).toMatchObject({ nx: true, ex: 300 });
    });

    // ── 2 + 3 + 4 + 5 + 10. the deterministic three-runner overlap ─────────
    it('10. A/B/C: expired lease superseded by B; A must NOT delete B’s lock; C denied; B deletes own lock', async () => {
        let resolveA!: (v: string) => void;
        let resolveB!: (v: string) => void;
        const workA = jest.fn(() => new Promise<string>((res) => { resolveA = res; }));
        const workB = jest.fn(() => new Promise<string>((res) => { resolveB = res; }));
        const workC = jest.fn(() => Promise.resolve('C-must-never-run'));

        // A acquires token A and its handler is still running…
        const pA = withCronLock('cron:money', 100, workA);

        // …when A's TTL expires (clock advances past the lease).
        fakeRedis.__advanceMs(101_000);

        // B acquires token B over the expired lease (NX succeeds — key gone).
        // (The fake's set implementation runs synchronously at call time, so
        // B's lease is in the store from this line; the handler start is a
        // microtask — flush one macrotask before asserting it.)
        const pB = withCronLock('cron:money', 100, workB);
        await new Promise((r) => setTimeout(r, 0));
        expect(workB).toHaveBeenCalledTimes(1);

        // C attempts acquisition while B owns the key → denied, handler never runs.
        const pC = withCronLock('cron:money', 100, workC);

        // A's handler completes. A's release MUST NOT delete B's live lock.
        resolveA('A-done');
        const rA = await pA;

        // matrix 2: A and B used different tokens
        const [tokenA, tokenB] = storedTokens();
        expect(tokenA).not.toBe(tokenB);

        // matrix 3: B's lease survived A's release (ACCEPTANCE INVARIANT)
        expect(fakeRedis.__store.get(LOCK_KEY)?.value).toBe(tokenB);

        // A's outcome: business value preserved, completed, with an observable
        // supersession diagnostic (overlap evidence), and NO unconditional del.
        expect(rA).toEqual({ status: 'completed', value: 'A-done' });
        expect(fakeRedis.del).not.toHaveBeenCalled();
        expect(
            warnSpy.mock.calls.some((c) => JSON.stringify(c).includes('SUPERSEDED'))
        ).toBe(true);
        expect(
            (captureMessage as jest.Mock).mock.calls.some((c) =>
                JSON.stringify(c).includes('SUPERSEDED')
            )
        ).toBe(true);

        // matrix 4: C was denied
        const rC = await pC;
        expect(rC).toEqual({ status: 'skipped-lock-busy' });
        expect(workC).not.toHaveBeenCalled();

        // matrix 5: B releases with token B → B's lock is deleted
        resolveB('B-done');
        const rB = await pB;
        expect(rB).toEqual({ status: 'completed', value: 'B-done' });
        expect(fakeRedis.__store.has(LOCK_KEY)).toBe(false);

        // exactly-once execution across the whole scenario
        expect(workA).toHaveBeenCalledTimes(1);
        expect(workB).toHaveBeenCalledTimes(1);
        expect(workC).toHaveBeenCalledTimes(0);
    });

    // ── 6. expired key, no replacement: safe no-op ──────────────────────────
    it('6. release after expiry with no successor: safe no-op, deletes nothing, creates nothing', async () => {
        const fn = jest.fn(() => Promise.resolve('done'));
        const p = withCronLock('cron:money', 100, fn);

        fakeRedis.__advanceMs(101_000); // lease expires mid-run, nobody re-acquires

        const r = await p;
        expect(fn).toHaveBeenCalledTimes(1);
        expect(r).toEqual({ status: 'completed', value: 'done' });

        // the release was a compare-and-delete NO-OP — not a plain del, not a
        // failure, and it did not delete or create any key
        expect(fakeRedis.eval).toHaveBeenCalledTimes(1);
        expect(fakeRedis.del).not.toHaveBeenCalled();
        expect(fakeRedis.__store.has(LOCK_KEY)).toBe(false);
        expect(
            warnSpy.mock.calls.some((c) => JSON.stringify(c).includes('expired'))
        ).toBe(true);
        // an ordinary no-op is NOT release uncertainty — no uncertain outcome,
        // no release-uncertainty alert
        expect(r).not.toHaveProperty('releaseError');
    });

    // ── 7. eval rejection: release uncertainty, value preserved, no rerun ───
    it('7. compare-and-delete rejection/timeout: completed-release-uncertain, no rerun, no del fallback', async () => {
        fakeRedis.eval.mockRejectedValue(new Error('Upstash: EVAL timeout'));

        const fn = jest.fn(() => Promise.resolve('ran-once'));
        const r = await withCronLock('cron:money', 300, fn);

        expect(fn).toHaveBeenCalledTimes(1); // never rerun
        expect(r).toEqual({
            status: 'completed-release-uncertain',
            value: 'ran-once',
            releaseError: expect.objectContaining({ message: 'Upstash: EVAL timeout' }),
        });
        // no fallback to unconditional DEL — ever
        expect(fakeRedis.del).not.toHaveBeenCalled();
    });

    // ── 8. handler failure stays primary when release also fails ────────────
    it('8. handler error remains primary; eval failure is secondary evidence', async () => {
        fakeRedis.eval.mockRejectedValue(new Error('release partition'));

        const original = new Error('handler original failure');
        const fn = jest.fn(() => Promise.reject(original));
        const r = await withCronLock('cron:money', 300, fn);

        expect(r).toEqual({
            status: 'handler-failed',
            error: original,
            releaseError: expect.objectContaining({ message: 'release partition' }),
        });
    });

    // ── 9. existing contract semantics remain intact through the new boundary ─
    it('9a. lock-busy: handler never runs, skip outcome (contract preserved)', async () => {
        const fn = jest.fn(() => Promise.resolve('nope'));
        const first = withCronLock('cron:money', 300, () => Promise.resolve('first'));
        const r = await withCronLock('cron:money', 300, fn);

        expect(r).toEqual({ status: 'skipped-lock-busy' });
        expect(fn).not.toHaveBeenCalled();
        await first;
    });

    it('9b. acquire failure: infrastructure failure, never a benign skip', async () => {
        fakeRedis.set.mockRejectedValue(new Error('ECONNREFUSED partition'));
        const fn = jest.fn(() => Promise.resolve('nope'));
        const r = await withCronLock('cron:money', 300, fn);

        expect(r).toEqual({
            status: 'acquire-failed',
            error: expect.objectContaining({ message: 'ECONNREFUSED partition' }),
        });
        expect(fn).not.toHaveBeenCalled();
    });

    it('9c. ordinary success releases via compare-and-delete with this run’s token', async () => {
        const r = await withCronLock('cron:money', 300, () => Promise.resolve('ok'));

        expect(r).toEqual({ status: 'completed', value: 'ok' });
        expect(fakeRedis.del).not.toHaveBeenCalled();

        // the release used a REAL compare-and-delete command shape: a Lua
        // script addressing KEYS[1] with the owner token as ARGV[1]
        const [script, keys, args] = fakeRedis.eval.mock.calls[0];
        expect(script).toMatch(/redis\.call/);
        expect(script).toContain('DEL');
        expect(keys).toEqual([LOCK_KEY]);
        expect(args[0]).toMatch(HEX32);
        expect(args[0]).toBe(storedTokens()[0]);
        expect(fakeRedis.__store.has(LOCK_KEY)).toBe(false);
    });
});
