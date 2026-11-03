/**
 * L1 Property Test — COD Payment State Machine (v9 #3 graduation)
 */

import { describe, expect, test } from '@jest/globals';
import fc from 'fast-check';
import { isValidTransition, getValidTransitions, canUndoCodPaid, PaymentMethod, PaymentStatus } from '@/lib/payments/payment-state-machine';

const ALL_METHODS: PaymentMethod[] = ['RAZORPAY', 'COD'];
const ALL_STATUSES: PaymentStatus[] = [
    'PENDING', 'PAID', 'FAILED', 'COD_PENDING', 'COD_PAID',
    'REFUNDED', 'PARTIALLY_REFUNDED', 'REFUND_INITIATED',
];

describe('L1 Property: COD Payment State Machine (v9 #3 graduation)', () => {
    test('Property 1: Same-status transitions are always valid (idempotent)', async () => {
        await fc.assert(fc.asyncProperty(
            fc.constantFrom(...ALL_METHODS), fc.constantFrom(...ALL_STATUSES),
            async (method, status) => { expect(isValidTransition(method, status, status)).toBe(true); }
        ), { numRuns: 50 });
    });

    test('Property 2: Cross-rail transitions are NEVER valid', () => {
        for (const to of ['COD_PENDING', 'COD_PAID'] as PaymentStatus[])
            for (const from of ['PENDING', 'PAID', 'FAILED'] as PaymentStatus[])
                expect(isValidTransition('RAZORPAY', from, to)).toBe(false);
        for (const to of ['PENDING', 'PAID', 'FAILED'] as PaymentStatus[])
            for (const from of ['COD_PENDING', 'COD_PAID'] as PaymentStatus[])
                expect(isValidTransition('COD', from, to)).toBe(false);
    });

    test('Property 3: RAZORPAY rail allows only PENDING→PAID, PENDING→FAILED, PAID→FAILED + the WO-D refund lifecycle', () => {
        expect(isValidTransition('RAZORPAY', 'PENDING', 'PAID')).toBe(true);
        expect(isValidTransition('RAZORPAY', 'PENDING', 'FAILED')).toBe(true);
        expect(isValidTransition('RAZORPAY', 'PAID', 'FAILED')).toBe(true);
        expect(isValidTransition('RAZORPAY', 'PAID', 'PENDING')).toBe(false);
        expect(isValidTransition('RAZORPAY', 'FAILED', 'PENDING')).toBe(false);
        expect(isValidTransition('RAZORPAY', 'FAILED', 'PAID')).toBe(false);
        // WO-D r228: refund lifecycle on the online rail only.
        expect(isValidTransition('RAZORPAY', 'PAID', 'REFUND_INITIATED')).toBe(true);
        expect(isValidTransition('RAZORPAY', 'REFUND_INITIATED', 'REFUNDED')).toBe(true);
        expect(isValidTransition('RAZORPAY', 'REFUND_INITIATED', 'PARTIALLY_REFUNDED')).toBe(true);
        expect(isValidTransition('RAZORPAY', 'REFUND_INITIATED', 'PAID')).toBe(true); // queue-write failure rollback
        expect(isValidTransition('RAZORPAY', 'REFUNDED', 'PAID')).toBe(false);        // terminal
        expect(isValidTransition('RAZORPAY', 'PARTIALLY_REFUNDED', 'PAID')).toBe(false); // terminal
        expect(isValidTransition('RAZORPAY', 'PAID', 'REFUNDED')).toBe(false);       // must claim first
        expect(isValidTransition('RAZORPAY', 'PAID', 'PARTIALLY_REFUNDED')).toBe(false);
        expect(isValidTransition('RAZORPAY', 'REFUND_INITIATED', 'FAILED')).toBe(false);
    });

    test('Property 4: COD rail allows only COD_PENDING→COD_PAID and COD_PAID→COD_PENDING — refunds NEVER ride the cash rail', () => {
        expect(isValidTransition('COD', 'COD_PENDING', 'COD_PAID')).toBe(true);
        expect(isValidTransition('COD', 'COD_PAID', 'COD_PENDING')).toBe(true);
        expect(isValidTransition('COD', 'COD_PENDING', 'PAID')).toBe(false);
        expect(isValidTransition('COD', 'COD_PAID', 'PAID')).toBe(false);
        // WO-D r228: gateway refunds are online-rail only; cash reconciliation
        // is manual by design. The state machine must say so structurally.
        expect(isValidTransition('COD', 'COD_PAID', 'REFUND_INITIATED')).toBe(false);
        expect(isValidTransition('COD', 'COD_PAID', 'REFUNDED')).toBe(false);
        expect(isValidTransition('COD', 'COD_PAID', 'PARTIALLY_REFUNDED')).toBe(false);
    });

    test('Property 5: getValidTransitions returns only valid targets (excluding self)', () => {
        expect(getValidTransitions('RAZORPAY', 'PENDING').sort()).toEqual(['FAILED', 'PAID']);
        expect(getValidTransitions('COD', 'COD_PENDING')).toEqual(['COD_PAID']);
        expect(getValidTransitions('COD', 'COD_PAID')).toEqual(['COD_PENDING']);
        expect(getValidTransitions('RAZORPAY', 'FAILED')).toEqual([]);
    });

    test('Property 6: canUndoCodPaid returns true within 24h, false after', () => {
        const now = new Date('2026-07-18T12:00:00Z');
        expect(canUndoCodPaid(now, now)).toBe(true);
        expect(canUndoCodPaid(new Date(now.getTime() - 60*60*1000), now)).toBe(true);
        expect(canUndoCodPaid(new Date(now.getTime() - 24*60*60*1000), now)).toBe(true);
        expect(canUndoCodPaid(new Date(now.getTime() - 25*60*60*1000), now)).toBe(false);
        expect(canUndoCodPaid(new Date(now.getTime() - 7*24*60*60*1000), now)).toBe(false);
    });

    test('Property 7: canUndoCodPaid accepts both Date and ISO string inputs', () => {
        const now = new Date();
        const recent = new Date(now.getTime() - 60000);
        expect(canUndoCodPaid(recent, now)).toBe(true);
        expect(canUndoCodPaid(recent.toISOString(), now)).toBe(true);
    });

    test('Property 8: exhaustive — all (method, from, to) combinations across the 8-state vocabulary', () => {
        const expectedValid = new Set([
            'RAZORPAY:PENDING:PENDING','RAZORPAY:PAID:PAID','RAZORPAY:FAILED:FAILED',
            'RAZORPAY:COD_PENDING:COD_PENDING','RAZORPAY:COD_PAID:COD_PAID',
            'RAZORPAY:REFUNDED:REFUNDED','RAZORPAY:PARTIALLY_REFUNDED:PARTIALLY_REFUNDED',
            'RAZORPAY:REFUND_INITIATED:REFUND_INITIATED',
            'COD:PENDING:PENDING','COD:PAID:PAID','COD:FAILED:FAILED',
            'COD:COD_PENDING:COD_PENDING','COD:COD_PAID:COD_PAID',
            'COD:REFUNDED:REFUNDED','COD:PARTIALLY_REFUNDED:PARTIALLY_REFUNDED',
            'COD:REFUND_INITIATED:REFUND_INITIATED',
            'RAZORPAY:PENDING:PAID','RAZORPAY:PENDING:FAILED','RAZORPAY:PAID:FAILED',
            'COD:COD_PENDING:COD_PAID','COD:COD_PAID:COD_PENDING',
            // WO-D r228 refund lifecycle (online rail only):
            'RAZORPAY:PAID:REFUND_INITIATED','RAZORPAY:REFUND_INITIATED:REFUNDED',
            'RAZORPAY:REFUND_INITIATED:PARTIALLY_REFUNDED','RAZORPAY:REFUND_INITIATED:PAID',
        ]);
        for (const m of ALL_METHODS) for (const f of ALL_STATUSES) for (const t of ALL_STATUSES) {
            expect(isValidTransition(m, f, t)).toBe(expectedValid.has(`${m}:${f}:${t}`));
        }
    });
});
