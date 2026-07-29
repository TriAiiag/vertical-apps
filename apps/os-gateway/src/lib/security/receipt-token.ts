import crypto from "crypto";

export function generateReceiptToken(orderId: string): string {
    const secret = process.env.ADMIN_SESSION_SECRET || "jayeone-receipt-token-secret-2026";
    return crypto.createHmac("sha256", secret).update(orderId).digest("hex").slice(0, 16);
}

export function verifyReceiptToken(orderId: string, token?: string | null): boolean {
    if (!token) return false;
    try {
        const expected = generateReceiptToken(orderId);
        return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
    } catch {
        return false;
    }
}
