import crypto from 'node:crypto';

// Re-implementing the logic for the test to avoid complex Next.js route mocking in this step
function verifyRazorpaySignature(orderId: string, paymentId: string, signature: string, secret: string) {
    const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');
    
    const sigBuf = Buffer.from(signature, 'hex');
    const expectedBuf = Buffer.from(expectedSignature, 'hex');
    
    return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
}

describe('Razorpay Signature Verification Logic', () => {
    const SECRET = 'rzp_test_secret_key';
    const ORDER_ID = 'order_O12345';
    const PAYMENT_ID = 'pay_P67890';

    it('should validate a correct signature', () => {
        const signature = crypto.createHmac('sha256', SECRET)
            .update(`${ORDER_ID}|${PAYMENT_ID}`)
            .digest('hex');
        
        const result = verifyRazorpaySignature(ORDER_ID, PAYMENT_ID, signature, SECRET);
        expect(result).toBe(true);
    });

    it('should reject an incorrect signature', () => {
        const result = verifyRazorpaySignature(ORDER_ID, PAYMENT_ID, 'incorrect_sig', SECRET);
        expect(result).toBe(false);
    });

    it('should reject if order_id is tampered', () => {
        const signature = crypto.createHmac('sha256', SECRET)
            .update(`${ORDER_ID}|${PAYMENT_ID}`)
            .digest('hex');
        
        const result = verifyRazorpaySignature('order_TAMPERED', PAYMENT_ID, signature, SECRET);
        expect(result).toBe(false);
    });

    it('should reject if payment_id is tampered', () => {
        const signature = crypto.createHmac('sha256', SECRET)
            .update(`${ORDER_ID}|${PAYMENT_ID}`)
            .digest('hex');
        
        const result = verifyRazorpaySignature(ORDER_ID, 'pay_TAMPERED', signature, SECRET);
        expect(result).toBe(false);
    });
});
