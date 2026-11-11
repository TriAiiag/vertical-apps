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

/**
 * dateLabel input contract (J3 red, seed -1105504074, path 32:0:0:3:28:23,
 * counterexample [[],[],"NaN "] — corrected at the test-contract boundary).
 *
 * Every call site of generatePnLWhatsAppSummary passes a label from exactly
 * three shapes (pnl-dashboard.tsx:83-89 is the only production caller;
 * Property 5 pins the JSDoc example):
 *   1. `Today (<day-numeric> <month-short>)` — e.g. `Today (18 Jul)`, from
 *      `new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })`
 *      (day 1–31, unpadded; month from the 12 short English month names);
 *   2. `Last 7 Days`;
 *   3. `Last 30 Days`.
 *
 * Arbitrary free text is NOT part of this contract. The old Property 4 fed
 * `fc.string()` into `dateLabel`, so any label containing "NaN"/"undefined"
 * made `not.toContain('NaN')` unsatisfiable against the verbatim header echo
 * (`📊 P&L ${dateLabel}`) — an input echo, not a formatter defect. Verbatim
 * pass-through of arbitrary strings is pinned separately in Property 4b.
 */
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const dateLabelArbitrary = fc.oneof(
    fc.constantFrom('Last 7 Days', 'Last 30 Days'),
    fc
        .tuple(fc.integer({ min: 1, max: 31 }), fc.constantFrom(...MONTHS_SHORT))
        .map(([day, month]) => `Today (${day} ${month})`)
);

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
            dateLabelArbitrary,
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

    test('Property 4b: WhatsApp summary echoes an arbitrary dateLabel verbatim (pass-through, label-agnostic)', async () => {
        // The formatter interpolates dateLabel unescaped and untransformed
        // into the header (pnl-logic.ts: `📊 P&L ${dateLabel}`). This property
        // preserves the old arbitrary-string coverage for exactly that
        // behavior. The no-NaN oracle deliberately does NOT run here: a label
        // like "NaN " legitimately appears in the header as input echo — the
        // NaN-free guarantee applies to the computed sections and is asserted
        // over the contract domain in Property 4 and deterministically in the
        // J3 regression below.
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
            }
        ), { numRuns: 100 });
    });

    test('Regression (J3 counterexample class): out-of-contract "NaN " label echoes verbatim in the header while computed sections stay NaN-free', () => {
        // Exact J3 failure input (seed -1105504074, path 32:0:0:3:28:23,
        // counterexample [[],[],"NaN "]). "NaN " is not a valid dateLabel
        // under the production contract; the formatter's obligation is to
        // echo it verbatim (pass-through) and keep the numeric sections
        // free of NaN — which is what made the OLD property's unconditional
        // `not.toContain('NaN')` self-contradictory for this input class.
        // The "undefined" variant pins the same class for the other banned
        // token (Chair R327.7: deterministic NaN and undefined regressions).
        const res = calculatePnL([], []);
        const summary = generatePnLWhatsAppSummary(res, 'NaN ');
        expect(summary).toBe(`📊 P&L NaN \nRevenue: ₹0 (Online ₹0 + COD ₹0)\nExpenses: ₹0 (None)\nNet Profit: ₹0`);
        const [header, ...bodyLines] = summary.split('\n');
        expect(header).toBe('📊 P&L NaN ');
        const body = bodyLines.join('\n');
        expect(body).not.toContain('NaN');
        expect(body).not.toContain('undefined');

        const undefinedLabelSummary = generatePnLWhatsAppSummary(res, 'undefined');
        expect(undefinedLabelSummary).toBe(`📊 P&L undefined\nRevenue: ₹0 (Online ₹0 + COD ₹0)\nExpenses: ₹0 (None)\nNet Profit: ₹0`);
        const [undefinedHeader, ...undefinedBodyLines] = undefinedLabelSummary.split('\n');
        expect(undefinedHeader).toBe('📊 P&L undefined');
        const undefinedBody = undefinedBodyLines.join('\n');
        expect(undefinedBody).not.toContain('NaN');
        expect(undefinedBody).not.toContain('undefined');
    });

    test('Regression (input contract): every production dateLabel shape renders exactly', () => {
        const orders: PnLOrderInput[] = [
            { total_amount: 900, payment_status: 'PAID' },
            { total_amount: 100, payment_status: 'COD_PAID' }
        ];
        const expenses: PnLExpenseInput[] = [
            { category: 'FUEL', amount: 250 }
        ];
        const res = calculatePnL(orders, expenses);
        const expectedBody = `Revenue: ₹1,000 (Online ₹900 + COD ₹100)\nExpenses: ₹250 (Fuel ₹250)\nNet Profit: ₹750`;
        // Shape 1 — `Today (<day> <month>)`, both day boundaries of the
        // unpadded 1–31 domain (pnl-dashboard.tsx:86):
        expect(generatePnLWhatsAppSummary(res, 'Today (1 Jan)')).toBe(`📊 P&L Today (1 Jan)\n${expectedBody}`);
        expect(generatePnLWhatsAppSummary(res, 'Today (31 Dec)')).toBe(`📊 P&L Today (31 Dec)\n${expectedBody}`);
        // Shapes 2 & 3 — fixed range labels (pnl-dashboard.tsx:87-88):
        expect(generatePnLWhatsAppSummary(res, 'Last 7 Days')).toBe(`📊 P&L Last 7 Days\n${expectedBody}`);
        expect(generatePnLWhatsAppSummary(res, 'Last 30 Days')).toBe(`📊 P&L Last 30 Days\n${expectedBody}`);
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
