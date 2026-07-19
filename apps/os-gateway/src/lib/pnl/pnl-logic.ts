export type ExpenseCategory = 'PROCUREMENT' | 'FUEL' | 'PACKAGING' | 'OTHER';

export interface PnLOrderInput {
    total_amount: number;
    payment_status?: string | null;
    payment_method?: string | null;
}

export interface PnLExpenseInput {
    id?: string;
    category: ExpenseCategory | string;
    amount: number;
    description?: string | null;
    expense_date?: string | null;
}

export interface PnLSummary {
    onlineRevenue: number;
    codRevenue: number;
    totalRevenue: number;
    procurementExpense: number;
    fuelExpense: number;
    packagingExpense: number;
    otherExpense: number;
    totalExpenses: number;
    netProfit: number;
}

/**
 * Pure calculation of P&L metrics from orders and expenses.
 * Guarantees arithmetic invariant: totalRevenue - totalExpenses === netProfit
 */
export function calculatePnL(
    orders: PnLOrderInput[],
    expenses: PnLExpenseInput[]
): PnLSummary {
    let onlineRevenue = 0;
    let codRevenue = 0;

    for (const o of orders) {
        const amt = Number(o.total_amount) || 0;
        if (amt < 0) continue; // safety filter against malformed negative order totals
        const status = o.payment_status || '';
        if (status === 'PAID') {
            onlineRevenue += amt;
        } else if (status === 'COD_PAID') {
            codRevenue += amt;
        }
    }

    let procurementExpense = 0;
    let fuelExpense = 0;
    let packagingExpense = 0;
    let otherExpense = 0;

    for (const e of expenses) {
        const amt = Number(e.amount) || 0;
        if (amt < 0) continue; // safety filter against negative expense records
        const cat = (e.category || 'OTHER').toUpperCase();
        if (cat === 'PROCUREMENT') {
            procurementExpense += amt;
        } else if (cat === 'FUEL') {
            fuelExpense += amt;
        } else if (cat === 'PACKAGING') {
            packagingExpense += amt;
        } else {
            otherExpense += amt;
        }
    }

    const totalRevenue = onlineRevenue + codRevenue;
    const totalExpenses = procurementExpense + fuelExpense + packagingExpense + otherExpense;
    const netProfit = totalRevenue - totalExpenses;

    return {
        onlineRevenue,
        codRevenue,
        totalRevenue,
        procurementExpense,
        fuelExpense,
        packagingExpense,
        otherExpense,
        totalExpenses,
        netProfit,
    };
}

export function formatINR(val: number): string {
    const absVal = Math.abs(Math.round(val));
    const sign = val < 0 ? '-' : '';
    // Use Intl.NumberFormat for Indian numbering system (e.g. 1,00,000)
    return `${sign}₹${absVal.toLocaleString('en-IN')}`;
}

/**
 * Generates the WhatsApp summary string exactly matching the required pattern:
 * 📊 P&L Today (18 Jul)
 * Revenue: ₹2,450 (Online ₹1,200 + COD ₹1,250)
 * Expenses: ₹800 (Procurement ₹600 + Fuel ₹200)
 * Net Profit: ₹1,650
 */
export function generatePnLWhatsAppSummary(summary: PnLSummary, dateLabel: string): string {
    const revStr = `${formatINR(summary.totalRevenue)} (Online ${formatINR(summary.onlineRevenue)} + COD ${formatINR(summary.codRevenue)})`;

    const expenseParts: string[] = [];
    if (summary.procurementExpense > 0) expenseParts.push(`Procurement ${formatINR(summary.procurementExpense)}`);
    if (summary.fuelExpense > 0) expenseParts.push(`Fuel ${formatINR(summary.fuelExpense)}`);
    if (summary.packagingExpense > 0) expenseParts.push(`Packaging ${formatINR(summary.packagingExpense)}`);
    if (summary.otherExpense > 0) expenseParts.push(`Other ${formatINR(summary.otherExpense)}`);

    let expDetail = expenseParts.join(' + ');
    if (!expDetail) {
        expDetail = 'None';
    }

    const expStr = `${formatINR(summary.totalExpenses)} (${expDetail})`;
    const netStr = formatINR(summary.netProfit);

    return `📊 P&L ${dateLabel}\nRevenue: ${revStr}\nExpenses: ${expStr}\nNet Profit: ${netStr}`;
}
