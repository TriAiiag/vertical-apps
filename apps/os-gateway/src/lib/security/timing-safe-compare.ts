/**
 * Web Crypto API based Constant-Time String Comparison
 * 
 * Safely compares two strings for equality without leaking timing information
 * that could be used in a side-channel attack. Compatible with Next.js Edge runtime.
 */
export async function timingSafeCompare(
    a: string | null | undefined, 
    b: string | null | undefined
): Promise<boolean> {
    // Fail-Closed: If the expected system secret is missing/empty, instantly reject.
    // This prevents a catastrophic fail-open if the environment variable is unconfigured 
    // and an attacker intentionally omits the auth header (hash('') === hash('')).
    if (!a) {
        return false;
    }

    // Safely coalesce the incoming input to an empty string to prevent TypeErrors
    const safeB = b || '';

    // DoS Protection: Ensure neither string is maliciously large before allocating buffers
    if (a.length > 512 || safeB.length > 512) {
        return false;
    }

    const encoder = new TextEncoder();
    
    // Generate SHA-256 digests
    // We hash both strings regardless of length to prevent a short-circuit timing leak
    const hashABuf = await crypto.subtle.digest("SHA-256", encoder.encode(a));
    const hashBBuf = await crypto.subtle.digest("SHA-256", encoder.encode(safeB));

    const hashA = new Uint8Array(hashABuf);
    const hashB = new Uint8Array(hashBBuf);

    // Constant-time bitwise byte array comparison
    let result = 0;
    for (let i = 0; i < hashA.byteLength; i++) {
        result |= hashA[i] ^ hashB[i];
    }
    
    return result === 0;
}
