/**
 * L1 Property Test — Daily P&L Accounting Logic (v9 Option B graduation)
 */

import { describe, expect, test } from '@jest/globals';
import fc from 'fast-check';
import { calculatePnL, generatePnLWhatsAppSummary, PnLOrderInput, PnLExpenseInput, ExpenseCategory } from '@/lib/pnl/pnl-logic';

const ALL_STATUSES = ['PAID', 'COD_PAID', 'PENDING', 'FAILED', 'COD_PENDING', null, 'other'];
const ALL_CATEGORIES: ExpenseCategory[] = ['PROCUREMENT', 'FUEL', 'PACKAGING', 'OTHER'];

const orderArbitrary = fc.record({
    total_amount: fc.integer({ min: 0, max: 500000 }),
    payment_status: fc.constantFrom(...ALL_STATUSES),
    payment_method: fc.constantFrom('RAZORPAY', 'COD', null)
});

const expenseArbitrary = fc.record({
    category: fc.constantFrom(...ALL_CATEGORIES, 'unknown_cat'),
    amount: fc.integer({ min: 0, max: 200000 }),
    description: fc.option(fc.string({ maxLength: 50 }), { nil: null })
});

describe('L1 Property: Daily P&L Arithmetic Invariant (v9 Option B)', () => {
    test('Property 1: Fundamental Accounting Invariant (revenue - expenses === netProfit)', async () => {
        await fc.assert(fc.asyncProperty(
            fc.array(orderArbitrary),
            fc.array(expenseArbitrary),
            async (orders, expenses) => {
                const res = calculatePnL(orders, expenses);
                expect(res.netProfit).toBe(res.totalRevenue - res.totalExpenses);
            }
        ), { numRuns: 100 });
    });

    test('Property 2: Revenue component additive identity (totalRevenue === onlineRevenue + codRevenue)', async () => {
        await fc.assert(fc.asyncProperty(
            fc.array(orderArbitrary),
            fc.array(expenseArbitrary),
            async (orders, expenses) => {
                const res = calculatePnL(orders, expenses);
                expect(res.totalRevenue).toBe(res.onlineRevenue + res.codRevenue);
                expect(res.onlineRevenue).toBeGreaterThanOrEqual(0);
                expect(res.codRevenue).toBeGreaterThanOrEqual(0);
            }
        ), { numRuns: 100 });
    });

    test('Property 3: Expense component additive identity (totalExpenses === sum of 4 categories)', async () => {
        await fc.assert(fc.asyncProperty(
            fc.array(orderArbitrary),
            fc.array(expenseArbitrary),
            async (orders, expenses) => {
                const res = calculatePnL(orders, expenses);
                const sumParts = res.procurementExpense + res.fuelExpense + res.packagingExpense + res.otherExpense;
                expect(res.totalExpenses).toBe(sumParts);
            }
        ), { numRuns: 100 });
    });

    test('Property 4: WhatsApp summary string format and stability across arbitrary datasets', async () => {
        await fc.assert(fc.asyncProperty(
            fc.array(orderArbitrary),
            fc.array(expenseArbitrary),
            fc.string({ minLength: 1, maxLength: 30 }),
            async (orders, expenses, dateLabel) => {
                const res = calculatePnL(orders, expenses);
                const summary = generatePnLWhatsAppSummary(res, dateLabel);
                expect(summary).toContain(`📊 P&L ${dateLabel}`);
                expect(summary).toContain(`Revenue: `);
                expect(summary).toContain(`Expenses: `);
                expect(summary).toContain(`Net Profit: `);
                expect(summary).not.toContain('NaN');
                expect(summary).not.toContain('undefined');
            }
        ), { numRuns: 100 });
    });

    test('Property 5: Known exact calculation (example from requirements)', () => {
        const orders: PnLOrderInput[] = [
            { total_amount: 1200, payment_status: 'PAID' },
            { total_amount: 1250, payment_status: 'COD_PAID' },
            { total_amount: 500, payment_status: 'PENDING' } // excluded
        ];
        const expenses: PnLExpenseInput[] = [
            { category: 'PROCUREMENT', amount: 600 },
            { category: 'FUEL', amount: 200 }
        ];

        const res = calculatePnL(orders, expenses);
        expect(res.onlineRevenue).toBe(1200);
        expect(res.codRevenue).toBe(1250);
        expect(res.totalRevenue).toBe(2450);
        expect(res.procurementExpense).toBe(600);
        expect(res.fuelExpense).toBe(200);
        expect(res.totalExpenses).toBe(800);
        expect(res.netProfit).toBe(1650);

        const summary = generatePnLWhatsAppSummary(res, 'Today (18 Jul)');
        const expected = `📊 P&L Today (18 Jul)\nRevenue: ₹2,450 (Online ₹1,200 + COD ₹1,250)\nExpenses: ₹800 (Procurement ₹600 + Fuel ₹200)\nNet Profit: ₹1,650`;
        expect(summary).toBe(expected);
    });
});
