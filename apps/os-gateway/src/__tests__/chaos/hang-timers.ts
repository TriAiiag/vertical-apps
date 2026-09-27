/**
 * #60 review fix 2 — abandoned-timer hygiene for chaos fault injection.
 *
 * The S-suite handlers inject multi-second hangs (msw delay() / raw
 * setTimeout). In enforce mode the resilience policy cuts the call at
 * its budget (250ms / 400ms / ...) long before the injected delay
 * resolves, so the underlying timer stays live after the test completes
 * — surfacing as a Jest open handle (verified on this branch pre-fix:
 * `--detectOpenHandles` on S3 reports "1 open handle ... ● Timeout").
 *
 * This helper keeps the fault semantics IDENTICAL (a handler that
 * resolves after `ms`) but registers every hang for afterEach
 * EARLY-SETTLEMENT. Two deliberate design points:
 *
 *   * SETTLE, not discard: clearing the timer alone would leave the
 *     handler promise forever pending, which leaves the msw-intercepted
 *     request forever un-answered — the socket/response stream then
 *     dangles as an HTTPINCOMINGMESSAGE open handle (caught on the first
 *     fix attempt: timer handle gone, 3 stream handles appeared).
 *     Early-settling lets the handler return, msw complete the response,
 *     and the socket drain.
 *
 *   * NOT jest.useFakeTimers(): the S-suite asserts REAL wall-clock
 *     behavior (policy cuts at 250ms, half-open recovery after 320ms,
 *     elapsed < 5000ms) — fake timers would rewrite the tripwire
 *     contract, not clean it up.
 *
 * Report-only (receipt) runs await the full duration and are unaffected
 * — settle on an already-settled hang is a no-op.
 */
interface LiveHang {
    timer: NodeJS.Timeout;
    settle: () => void;
}

const liveHangs = new Set<LiveHang>();

/** Fault-injection hang: resolves after `ms`; early-settleable via settleHangTimers(). */
export function hang(ms: number): Promise<void> {
    return new Promise((resolve) => {
        const entry: LiveHang = {
            timer: setTimeout(() => {
                liveHangs.delete(entry);
                resolve();
            }, ms),
            settle: resolve,
        };
        liveHangs.add(entry);
    });
}

/**
 * afterEach cleanup: early-settles hangs abandoned by policy-cut calls —
 * timers stop, handlers return, intercepted requests complete, sockets drain.
 */
export function settleHangTimers(): void {
    for (const { timer, settle } of liveHangs) {
        clearTimeout(timer);
        settle();
    }
    liveHangs.clear();
}
