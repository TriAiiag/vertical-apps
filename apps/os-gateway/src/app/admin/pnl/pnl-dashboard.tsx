"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { DollarSign, PlusCircle, Trash2, Share2, Copy, Check, TrendingUp, TrendingDown, Calendar, AlertCircle } from "lucide-react";
import toast from "react-hot-toast";
import { getSupabase } from "@/lib/supabase";
import { calculatePnL, generatePnLWhatsAppSummary, formatINR, ExpenseCategory, PnLSummary, PnLExpenseInput } from "@/lib/pnl/pnl-logic";

export function PnLDashboard() {
    const [orders, setOrders] = useState<any[]>([]);
    const [expenses, setExpenses] = useState<PnLExpenseInput[]>([]);
    const [loading, setLoading] = useState(true);
    const [dateRange, setDateRange] = useState<'today' | '7day' | '30day'>('today');
    const [copied, setCopied] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    // Form states for manual expense entry
    const [category, setCategory] = useState<ExpenseCategory>('PROCUREMENT');
    const [amount, setAmount] = useState<string>('');
    const [description, setDescription] = useState<string>('');
    const [expenseDate, setExpenseDate] = useState<string>(() => {
        return new Date().toISOString().split('T')[0];
    });
    const [submitting, setSubmitting] = useState(false);

    const fetchData = useCallback(async () => {
        setLoading(true);
        setErrorMsg(null);
        const supabase = getSupabase();

        const tzOffsetMs = 5.5 * 60 * 60 * 1000; // IST = UTC+5:30
        const now = new Date();
        let since: Date;
        let sinceDateStr: string;

        if (dateRange === 'today') {
            const istMidnight = new Date(now.getTime() + tzOffsetMs);
            istMidnight.setHours(0, 0, 0, 0);
            since = new Date(istMidnight.getTime() - tzOffsetMs);
            sinceDateStr = new Date(now.getTime() + tzOffsetMs).toISOString().split('T')[0];
        } else if (dateRange === '7day') {
            since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            sinceDateStr = new Date(since.getTime() + tzOffsetMs).toISOString().split('T')[0];
        } else {
            since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            sinceDateStr = new Date(since.getTime() + tzOffsetMs).toISOString().split('T')[0];
        }

        // 1. Fetch Orders (ONLY PAID or COD_PAID for revenue calculation)
        const { data: ordersData, error: ordersError } = await supabase
            .from('orders')
            .select('id, total_amount, payment_status, payment_method, created_at, customers(id, neighborhood_pod)')
            .gte('created_at', since.toISOString())
            .in('payment_status', ['PAID', 'COD_PAID']);

        // 2. Fetch Expenses from platform_expenses
        const { data: expensesData, error: expensesError } = await supabase
            .from('platform_expenses')
            .select('*')
            .gte('expense_date', sinceDateStr)
            .order('expense_date', { ascending: false })
            .order('created_at', { ascending: false });

        if (ordersError || expensesError) {
            console.error('[PnLDashboard] Fetch errors:', ordersError, expensesError);
            setErrorMsg('Could not load some P&L records. Please check permissions or network.');
        }

        setOrders(ordersData || []);
        setExpenses((expensesData as PnLExpenseInput[]) || []);
        setLoading(false);
    }, [dateRange]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // Calculate P&L summary deterministically
    const summary: PnLSummary = useMemo(() => {
        return calculatePnL(orders, expenses);
    }, [orders, expenses]);

    const dateLabel = useMemo(() => {
        const now = new Date();
        const dateStr = now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
        if (dateRange === 'today') return `Today (${dateStr})`;
        if (dateRange === '7day') return `Last 7 Days`;
        return `Last 30 Days`;
    }, [dateRange]);

    const handleAddExpense = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg(null);
        const numAmt = Number(amount);
        if (!numAmt || isNaN(numAmt) || numAmt <= 0 || !Number.isInteger(numAmt)) {
            setErrorMsg("Please enter a valid positive integer amount > 0.");
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch('/api/admin/expenses', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category,
                    amount: numAmt,
                    description: description.trim() || null,
                    expense_date: expenseDate
                })
            });
            const result = await res.json();
            if (!res.ok || !result.success) {
                setErrorMsg(result.error || "Failed to log expense.");
            } else {
                setAmount('');
                setDescription('');
                fetchData(); // refresh list and metrics
            }
        } catch (err: any) {
            setErrorMsg("Network error saving expense.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleDeleteExpense = async (id: string) => {
        if (!confirm("Remove this expense entry?")) return;
        try {
            const res = await fetch(`/api/admin/expenses/${id}`, { method: 'DELETE' });
            if (res.ok) {
                toast.success("Expense removed");
                fetchData();
            } else {
                toast.error("Could not delete expense.");
            }
        } catch {
            toast.error("Error communicating with server.");
        }
    };

    const handleWhatsAppShare = () => {
        const text = generatePnLWhatsAppSummary(summary, dateLabel);
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    };

    const handleCopySummary = () => {
        const text = generatePnLWhatsAppSummary(summary, dateLabel);
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className="space-y-8 p-6 max-w-6xl mx-auto">
            {/* Header with Range Toggles */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/60 p-6 rounded-2xl border border-slate-800 backdrop-blur-md">
                <div>
                    <h1 className="text-2xl font-bold text-white flex items-center gap-3">
                        <DollarSign className="w-7 h-7 text-emerald-400" />
                        Daily P&amp;L &amp; Expenses Accounting
                    </h1>
                    <p className="text-sm text-slate-400 mt-1">
                        Khatabook platform operating ledger for Jayeone Farm (Online + COD vs Fuel/Procurement/Packaging)
                    </p>
                </div>

                <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800/80">
                    {(['today', '7day', '30day'] as const).map((range) => (
                        <button
                            key={range}
                            onClick={() => setDateRange(range)}
                            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                                dateRange === range
                                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 font-semibold'
                                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                            }`}
                        >
                            {range === 'today' ? 'Today' : range === '7day' ? '7 Days' : '30 Days'}
                        </button>
                    ))}
                </div>
            </div>

            {errorMsg && (
                <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 p-4 rounded-xl flex items-center gap-3">
                    <AlertCircle className="w-5 h-5 shrink-0 text-rose-400" />
                    <p className="text-sm">{errorMsg}</p>
                </div>
            )}

            {/* P&L Cards Snapshot */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Revenue Card */}
                <div className="bg-slate-900/80 p-6 rounded-2xl border border-slate-800 flex flex-col justify-between shadow-xl">
                    <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-medium">Total Revenue</span>
                        <TrendingUp className="w-5 h-5 text-emerald-400" />
                    </div>
                    <div className="mt-4">
                        <h2 className="text-3xl font-extrabold text-white">{formatINR(summary.totalRevenue)}</h2>
                        <div className="mt-2 text-xs text-slate-400 flex items-center justify-between border-t border-slate-800/80 pt-2">
                            <span>Online (Razorpay): <strong className="text-slate-200">{formatINR(summary.onlineRevenue)}</strong></span>
                            <span>COD Paid: <strong className="text-slate-200">{formatINR(summary.codRevenue)}</strong></span>
                        </div>
                    </div>
                </div>

                {/* Expenses Card */}
                <div className="bg-slate-900/80 p-6 rounded-2xl border border-slate-800 flex flex-col justify-between shadow-xl">
                    <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-medium">Operating Expenses</span>
                        <TrendingDown className="w-5 h-5 text-amber-400" />
                    </div>
                    <div className="mt-4">
                        <h2 className="text-3xl font-extrabold text-amber-400">{formatINR(summary.totalExpenses)}</h2>
                        <div className="mt-2 grid grid-cols-2 gap-1 text-xs text-slate-400 border-t border-slate-800/80 pt-2">
                            <span>Procurement: <strong className="text-slate-200">{formatINR(summary.procurementExpense)}</strong></span>
                            <span>Fuel: <strong className="text-slate-200">{formatINR(summary.fuelExpense)}</strong></span>
                            <span>Packaging: <strong className="text-slate-200">{formatINR(summary.packagingExpense)}</strong></span>
                            <span>Other: <strong className="text-slate-200">{formatINR(summary.otherExpense)}</strong></span>
                        </div>
                    </div>
                </div>

                {/* Net Profit Card */}
                <div className={`p-6 rounded-2xl border flex flex-col justify-between shadow-xl ${
                    summary.netProfit >= 0
                        ? 'bg-gradient-to-br from-emerald-950/80 to-slate-900 border-emerald-500/30'
                        : 'bg-gradient-to-br from-rose-950/80 to-slate-900 border-rose-500/30'
                }`}>
                    <div className="flex items-center justify-between">
                        <span className="text-slate-300 font-medium">Net Profit / (Loss)</span>
                        <DollarSign className={`w-6 h-6 ${summary.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} />
                    </div>
                    <div className="mt-4">
                        <h2 className={`text-4xl font-black ${summary.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {formatINR(summary.netProfit)}
                        </h2>
                        <div className="mt-3 flex items-center gap-2">
                            <button
                                onClick={handleWhatsAppShare}
                                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition"
                            >
                                <Share2 className="w-3.5 h-3.5" /> Share WhatsApp
                            </button>
                            <button
                                onClick={handleCopySummary}
                                className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium py-2 px-3 rounded-lg flex items-center gap-1.5 border border-slate-700 transition"
                            >
                                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                {copied ? 'Copied' : 'Copy'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Bottom Grid: Log Form + Itemized List */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Form Col */}
                <div className="bg-slate-900/70 p-6 rounded-2xl border border-slate-800 lg:col-span-1">
                    <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
                        <PlusCircle className="w-5 h-5 text-emerald-400" />
                        Log Operating Expense
                    </h3>
                    <form onSubmit={handleAddExpense} className="space-y-4">
                        <div>
                            <label htmlFor="pnl-expense-category" className="block text-xs font-medium text-slate-400 mb-1">Expense Category</label>
                            <select
                                id="pnl-expense-category"
                                value={category}
                                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-emerald-500"
                            >
                                <option value="PROCUREMENT">🛒 Procurement (Vegetables/Inputs)</option>
                                <option value="FUEL">⛽ Fuel &amp; Transport</option>
                                <option value="PACKAGING">📦 Packaging &amp; Crates</option>
                                <option value="OTHER">⚡ Other Miscellaneous</option>
                            </select>
                        </div>

                        <div>
                            <label htmlFor="pnl-expense-amount" className="block text-xs font-medium text-slate-400 mb-1">Amount (₹ INR Integer)</label>
                            <input
                                id="pnl-expense-amount"
                                type="number"
                                required
                                min="1"
                                max="10000000"
                                placeholder="e.g. 600"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-emerald-500"
                            />
                        </div>

                        <div>
                            <label htmlFor="pnl-expense-date" className="block text-xs font-medium text-slate-400 mb-1">Date</label>
                            <input
                                id="pnl-expense-date"
                                type="date"
                                required
                                value={expenseDate}
                                onChange={(e) => setExpenseDate(e.target.value)}
                                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500"
                            />
                        </div>

                        <div>
                            <label htmlFor="pnl-expense-description" className="block text-xs font-medium text-slate-400 mb-1">Description / Note (Optional)</label>
                            <input
                                id="pnl-expense-description"
                                type="text"
                                maxLength={100}
                                placeholder="e.g. Purchased 40kg tomatoes from Anantapur mandi"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500"
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={submitting}
                            className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl shadow-lg shadow-emerald-600/20 transition flex items-center justify-center gap-2 text-sm"
                        >
                            <PlusCircle className="w-4 h-4" />
                            {submitting ? 'Saving...' : 'Add Expense'}
                        </button>
                    </form>
                </div>

                {/* Itemized List Col */}
                <div className="bg-slate-900/70 p-6 rounded-2xl border border-slate-800 lg:col-span-2 flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-bold text-white flex items-center gap-2">
                                <Calendar className="w-5 h-5 text-slate-400" />
                                Itemized Expenses ({expenses.length})
                            </h3>
                            <span className="text-xs text-slate-500">Showing {dateRange === 'today' ? "today's entries" : dateRange === '7day' ? 'last 7 days' : 'last 30 days'}</span>
                        </div>

                        {loading ? (
                            <div className="py-12 text-center text-slate-500 text-sm">Loading ledger entries...</div>
                        ) : expenses.length === 0 ? (
                            <div className="py-12 text-center border border-dashed border-slate-800 rounded-xl text-slate-500 text-sm">
                                No expenses logged for this date range yet.
                            </div>
                        ) : (
                            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                                {expenses.map((exp) => (
                                    <div
                                        key={exp.id || Math.random().toString()}
                                        className="bg-slate-950/80 p-4 rounded-xl border border-slate-800/80 flex items-center justify-between group hover:border-slate-700 transition"
                                    >
                                        <div className="flex items-center gap-3">
                                            <span className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                                                exp.category === 'PROCUREMENT' ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' :
                                                exp.category === 'FUEL' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                                                exp.category === 'PACKAGING' ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20' :
                                                'bg-slate-800 text-slate-300'
                                            }`}>
                                                {exp.category}
                                            </span>
                                            <div>
                                                <p className="text-sm text-slate-200 font-medium">
                                                    {exp.description || `${exp.category} operational expense`}
                                                </p>
                                                <p className="text-xs text-slate-500">
                                                    {exp.expense_date}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-4">
                                            <span className="text-base font-bold text-rose-400">
                                                -{formatINR(exp.amount)}
                                            </span>
                                            {exp.id && (
                                                <button
                                                    onClick={() => handleDeleteExpense(exp.id!)}
                                                    className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400 transition p-1"
                                                    title="Remove entry"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
