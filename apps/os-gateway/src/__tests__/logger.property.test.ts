/**
 * L1 Property Test — Structured Logger PII Redaction (Phase 1 #5)
 *
 * Tests that the logger NEVER leaks PII (phone numbers, emails, tokens)
 * in its output, regardless of input format.
 *
 * INVARIANTS:
 *   1. Phone numbers in field values are always masked (last 4 only)
 *   2. Email addresses are always masked (first char + domain)
 *   3. Bearer tokens are always [REDACTED]
 *   4. Fields named phone/email/token/password are always masked
 *   5. Log output is always valid JSON (parseable by log aggregators)
 *
 * Tier: L1 (property-based, deterministic, blocking).
 */

import { describe, expect, test } from '@jest/globals';
import fc from 'fast-check';

// Import the internal redactValue function for direct testing.
// We can't easily test logger.output because it goes to console.
// Instead, we extract + test the pure redaction logic.
import { logger } from '@/lib/logging/logger';

describe('L1 Property: Structured Logger PII Redaction', () => {

    test('Phone numbers in known PII fields are masked to last 4 digits', () => {
        // We test the logger.info output by capturing console.log
        const originalLog = console.log;
        let captured: string = '';
        console.log = (msg: string) => { captured = msg; };

        logger.info('customer created', {
            customerId: '123',
            phone: '9441500001',
            customer_phone: '+91 98765 43210',
            mobile: '07000000000',
        });

        console.log = originalLog;

        const parsed = JSON.parse(captured);
        expect(parsed.phone).toBe('******0001');
        expect(parsed.customer_phone).toBe('******3210');
        expect(parsed.mobile).toBe('******0000');
        expect(parsed.customerId).toBe('123'); // non-PII passes through
    });

    test('Email addresses are masked to first char + domain', () => {
        const originalLog = console.log;
        let captured: string = '';
        console.log = (msg: string) => { captured = msg; };

        logger.info('user registered', {
            email: 'john.doe@example.com',
            email_address: 'a@b.co',
        });

        console.log = originalLog;

        const parsed = JSON.parse(captured);
        expect(parsed.email).toBe('j***@example.com');
        expect(parsed.email_address).toBe('a***@b.co');
    });

    test('Bearer tokens are [REDACTED]', () => {
        const originalLog = console.log;
        let captured: string = '';
        console.log = (msg: string) => { captured = msg; };

        logger.info('auth header', {
            authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIi',
        });

        console.log = originalLog;

        const parsed = JSON.parse(captured);
        expect(parsed.authorization).toBe('[REDACTED]');
    });

    test('Token/password/secret/api_key fields are [REDACTED]', () => {
        const originalLog = console.log;
        let captured: string = '';
        console.log = (msg: string) => { captured = msg; };

        logger.info('config loaded', {
            token: 'abc123',
            password: 'mysecret',
            secret: 'supersecret',
            api_key: 'sk_live_12345',
        });

        console.log = originalLog;

        const parsed = JSON.parse(captured);
        expect(parsed.token).toBe('[REDACTED]');
        expect(parsed.password).toBe('[REDACTED]');
        expect(parsed.secret).toBe('[REDACTED]');
        expect(parsed.api_key).toBe('[REDACTED]');
    });

    test('Phone numbers embedded in arbitrary string values are redacted', () => {
        const originalLog = console.log;
        let captured: string = '';
        console.log = (msg: string) => { captured = msg; };

        logger.info('message sent', {
            message: 'Called customer at +91 94415 00001 and emailed john@example.com',
        });

        console.log = originalLog;

        const parsed = JSON.parse(captured);
        // The phone number in the message string should be masked
        expect(parsed.message).not.toContain('9441500001');
        expect(parsed.message).not.toContain('john@example.com');
        // Should contain some asterisks (masked)
        expect(parsed.message).toContain('*');
    });

    test('Log output is always valid JSON', () => {
        const originalLog = console.log;
        const captured: string[] = [];
        console.log = (msg: string) => { captured.push(msg); };

        logger.info('test 1', { foo: 'bar' });
        logger.info('test 2', { nested: { deep: { value: 123 } } });
        logger.info('test 3', { arr: [1, 2, 3] });
        logger.error('test 4', { err: 'something failed' });

        console.log = originalLog;

        for (const line of captured) {
            expect(() => JSON.parse(line)).not.toThrow();
        }
    });

    test('Property: random phone-like strings in phone fields are always masked', async () => {
        const originalLog = console.log;
        let captured: string = '';

        await fc.assert(
            fc.asyncProperty(
                fc.string({ minLength: 4, maxLength: 20 }).filter(s => /^[0-9+\s-]+$/.test(s)),
                async (phoneLike) => {
                    captured = '';
                    console.log = (msg: string) => { captured = msg; };
                    logger.info('test', { phone: phoneLike });
                    console.log = originalLog;

                    const parsed = JSON.parse(captured);
                    // The redacted phone should NOT contain the original string
                    // (unless it was too short to mask, in which case it's [REDACTED])
                    if (phoneLike.length >= 4) {
                        expect(parsed.phone).not.toBe(phoneLike);
                    }
                }
            ),
            { numRuns: 100, endOnFailure: true }
        );

        console.log = originalLog;
    });

    test('Log level filtering works (debug suppressed by default)', () => {
        const originalDebug = console.debug;
        const originalLog = console.log;
        let debugCalled = false;
        let infoCalled = false;
        console.debug = () => { debugCalled = true; };
        console.log = () => { infoCalled = true; };

        logger.debug('should be suppressed');
        logger.info('should appear');

        console.debug = originalDebug;
        console.log = originalLog;

        // Default LOG_LEVEL is 'info', so debug should NOT have been called
        expect(debugCalled).toBe(false);
        expect(infoCalled).toBe(true);
    });
});
