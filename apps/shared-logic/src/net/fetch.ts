/**
 * fetchWithRetry — shared network retry policy (r134, issue #103).
 *
 * Moved verbatim from the byte-identical twins that lived in BOTH
 * JayeonOS-Native/src/lib/fetchWithRetry.ts and
 * JayeonOS-Customer/src/lib/fetchWithRetry.ts (md5 c7fe0def... on both).
 * Those files are now re-export shims so existing relative imports keep
 * working.
 *
 * Browser-first (fetch / RequestInit / AbortSignal); NOT imported by the
 * gateway server and deliberately NOT re-exported by the gateway jest mock.
 */

// Ensures Authorization headers are preserved during retries
// Custom anySignal since AbortSignal.any crashes in older browsers (Chrome <116)
function anySignal(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

export async function fetchWithRetry(
  url: string,
  options?: RequestInit,
  maxRetries = 3,
  baseDelayMs = 500
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      // Per-attempt 8s timeout — prevents silent TCP stalls on 2G
      const attemptSignal = AbortSignal.timeout(8000);
      const mergedOptions: RequestInit = {
        ...options,
        signal: options?.signal
          ? anySignal([options.signal, attemptSignal])
          : attemptSignal,
      };
      const response = await fetch(url, mergedOptions);
      // Retry on 500 (server errors) in addition to existing codes
      if (!response.ok && [429, 500, 502, 503, 504].includes(response.status)) {
        throw new Error(`HTTP ${response.status}`);
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries - 1) {
        const jitter = Math.random() * 200;
        await new Promise((resolve) =>
          setTimeout(resolve, baseDelayMs * Math.pow(2, attempt) + jitter)
        );
      }
    }
  }
  throw lastError;
}
