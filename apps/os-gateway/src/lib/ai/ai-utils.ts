export async function withRetry<T>(
    fn: () => Promise<T>,
    maxRetries = 3,
    baseDelay = 1000
): Promise<T> {
    let lastError: any;
    for (let i = 0; i < maxRetries; i++) {
        try {
            return await fn();
        } catch (error: any) {
            lastError = error;
            // Only retry on transient errors (429, 5xx)
            const status = error.message?.match(/Status: (\d+)/)?.[1];
            const isTransient = status?.startsWith('5') || status === '429' || error.message?.includes('Fetch Failed: 5') || error.message?.includes('Fetch Failed: 429');
            
            if (!isTransient || i === maxRetries - 1) throw error;
            
            const delay = baseDelay * Math.pow(2, i);
            console.warn(`[AI-Utils] Retry ${i + 1}/${maxRetries} after ${delay}ms due to: ${error.message}`);
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
    throw lastError;
}
