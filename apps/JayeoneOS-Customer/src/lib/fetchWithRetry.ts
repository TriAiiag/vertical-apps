// Ensures Authorization headers are preserved during retries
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
          ? AbortSignal.any([options.signal, attemptSignal])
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
