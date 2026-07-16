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
      const response = await fetch(url, options);
      if (!response.ok) {
        if ([429, 502, 503, 504].includes(response.status)) {
          throw new Error(`HTTP ${response.status}`);
        }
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
