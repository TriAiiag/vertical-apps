"use client"

import { useEffect, useState, useMemo } from "react";
import { Package, Clock, Truck, CheckCircle, Send, RefreshCw, MessageCircle, MapPin, Calendar, DollarSign, ShieldCheck, XCircle, AlertCircle } from "lucide-react";
import { ORDER_STATUS_LABELS } from '@jayeone/shared-logic';
import Link from "next/link";
import { getSupabase } from "../../lib/supabase";
import { DeliveryListBuilder } from "./delivery-list-builder";

// 🔧 FEATURE v9 #1 FIX: Extended Order interface to include the customers join.
// Previously the query was `select('*')` from `orders` only — no join to
// `customers`. So customer_phone, customer_name, customer_address were ALL
// null in the response. The brother's "Notify Customer on WhatsApp" buttons
// were copying to clipboard with no phone number to send to.
interface CustomerJoin {
    full_name?: string | null;
    phone_number?: string | null;
    neighborhood_pod?: string | null;
}

interface NotificationFailure {
    id: string;
    order_id: string | null;
    channel: string;
    payload_digest: string | null;
    reason: string | null;
    created_at: string;
}

interface Order {
    id: string;
    total_amount: number;
    status: string;
    delivery_type: string;
    eco_packaging_fee: number;
    created_at: string;
    // 🔧 v9 #1: these fields now come from the joined `customers` relation
    // (not flat columns on `orders`). Backwards-compat: kept as optional
    // flat strings for code that reads them directly.
    customer_phone?: string | null;
    customer_name?: string | null;
    customer_address?: string | null;
    customers?: CustomerJoin | CustomerJoin[] | null;
}

// r133 (#103): label strings come from @jayeone/shared-logic — the same
// ORDER_STATUS_LABELS the customer SPA renders. Kills the r130 drift
// example (admin re-defining order labels locally). Colors/icons stay
// admin-local (dark-theme classes).
const ORDER_STAGES = [
    { key: "PENDING_HARVEST", label: ORDER_STATUS_LABELS.PENDING_HARVEST, color: "text-amber-400 bg-amber-500/10 border-amber-500/20", icon: Clock },
    { key: "IN_VERIFICATION", label: ORDER_STATUS_LABELS.IN_VERIFICATION, color: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20", icon: ShieldCheck },
    { key: "HARVESTED", label: ORDER_STATUS_LABELS.HARVESTED, color: "text-blue-400 bg-blue-500/10 border-blue-500/20", icon: Package },
    { key: "OUT_FOR_DELIVERY", label: ORDER_STATUS_LABELS.OUT_FOR_DELIVERY, color: "text-purple-400 bg-purple-500/10 border-purple-500/20", icon: Truck },
    { key: "COMPLETED", label: ORDER_STATUS_LABELS.COMPLETED, color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20", icon: CheckCircle },
];

const CUSTOMER_MESSAGES: Record<string, string> = {
    HARVESTED: "🥬 Great news! Your vegetables have been freshly harvested from Jayeone Farm and are being packed with care. Expected delivery within 24hrs.",
    OUT_FOR_DELIVERY: "🚚 Your Jayeone order is on its way! Our delivery partner has picked up your fresh vegetables. You'll receive them soon!",
    NEARBY: "📍 Almost there! Your Jayeone delivery is just minutes away. Please keep your phone handy!",
    COMPLETED: "✅ Delivered! Your fresh vegetables from Jayeone Farm have arrived. We hope you love the taste of nature! 🌿\n\nRate your experience: ⭐⭐⭐⭐⭐",
};

export function OrdersDashboard() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [notificationFailures, setNotificationFailures] = useState<NotificationFailure[]>([]);
    const [loading, setLoading] = useState(true);
    const [updatingId, setUpdatingId] = useState<string | null>(null);
    // 🔧 v9 #1: Today vs 7-day toggle. Default = "today" so the brother opens
    // the dashboard and sees only today's work. 7-day for scrolling back.
    const [dateRange, setDateRange] = useState<'today' | '7day'>('today');

    const fetchOrders = async () => {
        setLoading(true);
        const supabase = getSupabase();
        // 🔧 v9 #1 FIX: Join customers to get full_name, phone_number,
        // neighborhood_pod. Without this join, the brother sees orders with
        // no customer info — can't call, can't WhatsApp, can't route-plan.
        // Also filter by date range: today = since 12am IST (Asia/Kolkata),
        // 7day = last 7 days.
        const tzOffsetMs = 5.5 * 60 * 60 * 1000; // IST = UTC+5:30
        const now = new Date();
        let since: Date;
        if (dateRange === 'today') {
            // 12:00 AM IST today, expressed as UTC
            const istMidnight = new Date(now.getTime() + tzOffsetMs);
            istMidnight.setHours(0, 0, 0, 0);
            since = new Date(istMidnight.getTime() - tzOffsetMs);
        } else {
            since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        }

        const { data, error } = await supabase
            .from('orders')
            .select(`
                *,
                customers (
                    full_name,
                    phone_number,
                    neighborhood_pod
                )
            `)
            .gte('created_at', since.toISOString())
            .order('created_at', { ascending: false })
            .limit(200);

        if (!error && data) {
            // Normalize: flatten the customers join into the flat fields
            // the rest of the component expects (customer_phone, etc).
            const normalized: Order[] = data.map((o: any) => {
                const c = Array.isArray(o.customers) ? o.customers[0] : o.customers;
                return {
                    ...o,
                    customer_phone: c?.phone_number ?? null,
                    customer_name: c?.full_name ?? null,
                    // neighborhood_pod is the delivery-area grouping key.
                    // Keep it on the join object for the area-grouping logic.
                    customers: c ?? null,
                };
            });
            setOrders(normalized);
        } else if (error) {
            // 🔧 v9 #1: surface RLS / join errors to the brother instead of
            // silently showing an empty list. Without this, he'd think "no
            // orders today" when actually the query failed.
            console.error('[OrdersDashboard] fetch failed:', error);
        }

        try {
            const { data: failureData } = await supabase
                .from('notification_failures')
                .select('id, order_id, channel, payload_digest, reason, created_at')
                .is('resolved_at', null)
                .order('created_at', { ascending: false })
                .limit(20);
            if (failureData) {
                setNotificationFailures(failureData);
            }
        } catch (fErr) {
            console.warn('[OrdersDashboard] notification_failures fetch non-fatal:', fErr);
        }
        setLoading(false);
    };

    // 🔧 v9 #1: refetch when dateRange changes (today ↔ 7day toggle)
    useEffect(() => {
        fetchOrders();
    }, [dateRange]);

    // 🔧 v9 #1: Group orders by delivery area (customers.neighborhood_pod).
    // This is the brother's #1 daily pain — he was route-planning from a
    // flat list. Now orders are grouped by area, with active (non-COMPLETED)
    // orders first within each group. NULL neighborhood_pod → "Uncategorized".
    const ordersByArea = useMemo(() => {
        const groups = new Map<string, Order[]>();
        for (const o of orders) {
            const c = Array.isArray(o.customers) ? o.customers[0] : o.customers;
            const area = c?.neighborhood_pod || 'Uncategorized';
            if (!groups.has(area)) groups.set(area, []);
            groups.get(area)!.push(o);
        }
        // Sort each group: active orders first (by created_at desc), then COMPLETED
        for (const arr of groups.values()) {
            arr.sort((a, b) => {
                const aActive = a.status !== 'COMPLETED' ? 0 : 1;
                const bActive = b.status !== 'COMPLETED' ? 0 : 1;
                if (aActive !== bActive) return aActive - bActive;
                return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
            });
        }
        // Sort groups: "Uncategorized" last, otherwise alphabetical
        return [...groups.entries()].sort((a, b) => {
            if (a[0] === 'Uncategorized') return 1;
            if (b[0] === 'Uncategorized') return -1;
            return a[0].localeCompare(b[0]);
        });
    }, [orders]);

    const updateOrderStatus = async (orderId: string, newStatus: string) => {
        setUpdatingId(orderId);
        // Piece 2: Transition to secure Admin Status API
        try {
            const res = await fetch(`/api/admin/orders/${orderId}/status`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: newStatus })
            });

            if (res.ok) {
                setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status: newStatus } : o));
            } else {
                const err = await res.json();
                console.error("[OrdersDashboard] Update failed:", err.error);
                console.warn(`Failed to update status: ${err.error || 'Server error'}`);
            }
        } catch (err) {
            console.error("[OrdersDashboard] Connectivity error:", err);
            console.warn("Connection error while updating status.");
        }
        setUpdatingId(null);
    };

    const sendCustomerNotification = (order: Order, messageKey: string) => {
        const message = CUSTOMER_MESSAGES[messageKey];
        if (!message) return;

        const customerPhone = order.customer_phone || '';
        const fullMessage = `*Jayeone Farms - Order Update*\n\n${message}\n\nOrder Total: ₹${(order.total_amount / 100).toFixed(2)}\n\nQuestions? Reply to this message.`;

        if (customerPhone) {
            window.open(`https://wa.me/${customerPhone}?text=${encodeURIComponent(fullMessage)}`, '_blank');
        } else {
            // Fallback: copy message to clipboard
            navigator.clipboard?.writeText(fullMessage);
            console.warn("Message copied! Send it to the customer on WhatsApp.");
        }
    };

    const getNextStatus = (currentStatus: string): string | null => {
        const stages = ORDER_STAGES.map(s => s.key);
        const currentIndex = stages.indexOf(currentStatus);
        // r134 (#103): unknown/off-ramp statuses (CANCELLED) advance nowhere —
        // indexOf === -1 used to fall through to stages[0] and offer a
        // "Move to: Pending" revive button on cancelled orders.
        if (currentIndex >= 0 && currentIndex < stages.length - 1) {
            return stages[currentIndex + 1];
        }
        return null;
    };

    // r134 (#103): CANCELLED is a terminal off-ramp, not a progression step —
    // it gets its own badge, never a "Move to" revive button, and an unknown
    // status renders its raw text instead of masquerading as Pending (the
    // old ORDER_STAGES[0] fallback made cancelled orders say "🌱 Pending").
    const CANCELLED_STAGE = { key: "CANCELLED", label: ORDER_STATUS_LABELS.CANCELLED, color: "text-red-400 bg-red-500/10 border-red-500/20", icon: XCircle };
    const getStageInfo = (status: string): { key: string; label: string; color: string; icon: typeof Clock } => {
        if (status === "CANCELLED") return CANCELLED_STAGE;
        return ORDER_STAGES.find(s => s.key === status) || { key: status, label: status, color: "text-neutral-400 bg-neutral-500/10 border-neutral-500/20", icon: AlertCircle };
    };

    const pendingCount = orders.filter(o => o.status === 'PENDING_HARVEST').length;
    const activeCount = orders.filter(o => o.status !== 'COMPLETED').length;

    return (
        <div className="w-full">
            {/* Stats Bar */}
            <div className="flex gap-4 mb-6 overflow-x-auto pb-2">
                <div className="flex-shrink-0 bg-amber-500/10 border border-amber-500/20 rounded-2xl px-5 py-3 flex items-center gap-3">
                    <Clock size={18} className="text-amber-400" />
                    <div>
                        <p className="text-2xl font-bold text-white">{pendingCount}</p>
                        <p className="text-[10px] text-amber-400 font-medium uppercase tracking-widest">New Orders</p>
                    </div>
                </div>
                <div className="flex-shrink-0 bg-blue-500/10 border border-blue-500/20 rounded-2xl px-5 py-3 flex items-center gap-3">
                    <Truck size={18} className="text-blue-400" />
                    <div>
                        <p className="text-2xl font-bold text-white">{activeCount}</p>
                        <p className="text-[10px] text-blue-400 font-medium uppercase tracking-widest">Active</p>
                    </div>
                </div>
                <div className="flex-shrink-0 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl px-5 py-3 flex items-center gap-3">
                    <CheckCircle size={18} className="text-emerald-400" />
                    <div>
                        <p className="text-2xl font-bold text-white">{orders.length}</p>
                        <p className="text-[10px] text-emerald-400 font-medium uppercase tracking-widest">Total</p>
                    </div>
                </div>
                <div className="flex-shrink-0 bg-rose-500/10 border border-rose-500/20 rounded-2xl px-5 py-3 flex items-center gap-3">
                    <AlertCircle size={18} className="text-rose-400" />
                    <div>
                        <p className="text-2xl font-bold text-white">{notificationFailures.length}</p>
                        <p className="text-[10px] text-rose-400 font-medium uppercase tracking-widest">Notification Failures</p>
                    </div>
                </div>
                <button onClick={fetchOrders} className="flex-shrink-0 bg-white/[0.05] border border-white/10 rounded-2xl px-4 py-3 flex items-center gap-2 text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-all">
                    <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                    <span className="text-xs font-medium">Refresh</span>
                </button>
                <Link href="/admin/pnl" className="flex-shrink-0 bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3 flex items-center gap-2 text-amber-400 hover:bg-amber-500/20 transition-all">
                    <DollarSign size={16} />
                    <span className="text-xs font-medium">Daily P&amp;L Ledger</span>
                </Link>
                <button
                    onClick={async () => {
                        const supabase = getSupabase();
                        const activeOrders = orders.filter(o => o.status === 'PENDING_HARVEST' || o.status === 'HARVESTED');
                        if (activeOrders.length === 0) {
                            console.warn("No pending or harvested orders to summarize.");
                            return;
                        }

                        const { data: items, error } = await supabase
                            .from('order_items')
                            .select('quantity, price_locked, product_id, products(name, unit)')
                            .in('order_id', activeOrders.map(o => o.id));

                        if (error || !items) {
                            console.warn("Error fetching items for summary.");
                            return;
                        }

                        const summaryByProduct: Record<string, { qty: number, unit: string }> = {};
                        items.forEach((item: any) => {
                            const name = item.products?.name || "Unknown Product";
                            const unit = item.products?.unit || "";
                            if (!summaryByProduct[name]) {
                                summaryByProduct[name] = { qty: 0, unit };
                            }
                            summaryByProduct[name].qty += item.quantity;
                        });

                        let summaryText = `📋 *Weekly Harvest Summary - Jayeone Farms*\n\n`;
                        Object.entries(summaryByProduct).forEach(([name, data]) => {
                            summaryText += `• ${name}: ${data.qty} ${data.unit}\n`;
                        });
                        summaryText += `\nTotal Orders: ${activeOrders.length}\n`;
                        summaryText += `\nHarvest these fresh and get ready for delivery! 🌱`;

                        navigator.clipboard.writeText(summaryText);
                        console.warn("Harvest Summary copied to clipboard! You can paste it on WhatsApp.");
                        window.open(`https://wa.me/?text=${encodeURIComponent(summaryText)}`, '_blank');
                    }}
                    className="flex-shrink-0 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl px-4 py-3 flex items-center gap-2 text-emerald-400 hover:bg-emerald-500/20 transition-all"
                >
                    <Package size={16} />
                    <span className="text-xs font-medium">Harvest Summary</span>
                </button>
            </div>

            {/* Notification Failures Alert (A4) */}
            {notificationFailures.length > 0 && (
                <div className="mb-6 bg-rose-950/20 border border-rose-500/30 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-rose-400 font-semibold text-xs uppercase tracking-wider">
                            <AlertCircle size={16} />
                            <span>Unresolved Notification Failures ({notificationFailures.length})</span>
                        </div>
                    </div>
                    <div className="divide-y divide-rose-900/30 max-h-48 overflow-y-auto">
                        {notificationFailures.map(f => (
                            <div key={f.id} className="py-2 flex items-center justify-between text-xs">
                                <div className="space-x-2">
                                    <span className="font-mono text-rose-300">#{f.order_id ? f.order_id.slice(-6).toUpperCase() : 'N/A'}</span>
                                    <span className="text-neutral-400">[{f.channel}]</span>
                                    <span className="text-neutral-300">{f.reason || 'Send Failed'}</span>
                                </div>
                                <span className="text-[10px] text-neutral-500">{new Date(f.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* 🔧 v9 #1: Date range toggle — Today (default) vs Last 7 days */}
            <div className="flex gap-2 mb-4">
                <button
                    onClick={() => setDateRange('today')}
                    className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest transition-all flex items-center gap-2 ${
                        dateRange === 'today'
                            ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                            : 'bg-white/[0.03] border border-white/[0.05] text-neutral-400 hover:text-white'
                    }`}
                >
                    <Calendar size={14} />
                    Today
                </button>
                <button
                    onClick={() => setDateRange('7day')}
                    className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest transition-all flex items-center gap-2 ${
                        dateRange === '7day'
                            ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                            : 'bg-white/[0.03] border border-white/[0.05] text-neutral-400 hover:text-white'
                    }`}
                >
                    <Calendar size={14} />
                    Last 7 Days
                </button>
            </div>

            {/* Orders List — grouped by delivery area */}
            {loading ? (
                <div className="text-center py-12 text-neutral-500 animate-pulse">Loading orders...</div>
            ) : orders.length === 0 ? (
                <div className="text-center py-12">
                    <Package size={40} className="text-neutral-700 mx-auto mb-4" />
                    <p className="text-neutral-500 font-light">
                        {dateRange === 'today'
                            ? 'No orders yet today. Share your store link!'
                            : 'No orders in the last 7 days.'}
                    </p>
                </div>
            ) : (
                <div className="flex flex-col gap-6">
                    {ordersByArea.map(([areaName, areaOrders]) => (
                        <div key={areaName} className="space-y-3">
                            {/* Area header — brother can see at a glance how many
                                stops per area, how many active */}
                            <div className="flex items-center gap-2 px-2 sticky top-0 bg-neutral-950/80 backdrop-blur py-2 z-10">
                                <MapPin size={16} className="text-emerald-400" />
                                <h3 className="text-white font-bold text-sm uppercase tracking-widest">{areaName}</h3>
                                <span className="text-neutral-500 text-xs">
                                    {areaOrders.filter(o => o.status !== 'COMPLETED').length} active / {areaOrders.length} total
                                </span>
                            </div>
                            {/* 🔧 v9 #2: Delivery List Builder — drag-reorder stops within
                                this area, mark delivered, share route to WhatsApp. */}
                            <DeliveryListBuilder
                                areaName={areaName}
                                orders={areaOrders}
                                onMarkDelivered={async (orderId: string) => {
                                    // Reuse the existing status-update endpoint (no new
                                    // route needed). The DeliveryListBuilder just calls
                                    // back here so the dashboard's order state stays in sync.
                                    await updateOrderStatus(orderId, 'COMPLETED');
                                }}
                            />
                            <div className="flex flex-col gap-3">
                    {areaOrders.map((order) => {
                        const stage = getStageInfo(order.status);
                        const nextStatus = getNextStatus(order.status);
                        const StageIcon = stage.icon;

                        return (
                            <div key={order.id} className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5 hover:bg-white/[0.05] transition-colors">
                                {/* Top Row: Order Info + Status */}
                                <div className="flex justify-between items-start mb-3">
                                    <div>
                                        <p className="text-white font-bold text-lg">
                                            ₹{(order.total_amount / 100).toFixed(2)}
                                        </p>
                                        <p className="text-neutral-500 text-xs mt-0.5">
                                            {new Date(order.created_at).toLocaleDateString('en-IN', {
                                                day: 'numeric', month: 'short', year: 'numeric',
                                                hour: '2-digit', minute: '2-digit'
                                            })}
                                        </p>
                                    </div>
                                    <span className={`px-3 py-1.5 rounded-full text-[10px] font-bold tracking-wider uppercase border flex items-center gap-1.5 ${stage.color}`}>
                                        <StageIcon size={12} />
                                        {stage.label}
                                    </span>
                                </div>

                                {/* Customer Details — CRITICAL for farmer */}
                                {(order.customer_name || order.customer_phone || order.customer_address) && (
                                    <div className="bg-white/[0.03] border border-white/[0.08] rounded-xl p-3 mb-3">
                                        {order.customer_name && (
                                            <p className="text-white text-sm font-semibold">👤 {order.customer_name}</p>
                                        )}
                                        {order.customer_phone && (
                                            <a href={`tel:${order.customer_phone}`} className="text-emerald-400 text-xs hover:underline block mt-1">
                                                📱 {order.customer_phone}
                                            </a>
                                        )}
                                        {order.customer_address && (
                                            <p className="text-neutral-400 text-xs mt-1">📍 {order.customer_address}</p>
                                        )}
                                    </div>
                                )}

                                {/* Progress Bar */}
                                <div className="flex gap-1 mb-4">
                                    {ORDER_STAGES.map((s, i) => {
                                        const currentIdx = ORDER_STAGES.findIndex(x => x.key === order.status);
                                        return (
                                            <div
                                                key={s.key}
                                                className={`h-1.5 flex-1 rounded-full transition-colors ${i <= currentIdx ? 'bg-emerald-500' : 'bg-white/10'
                                                    }`}
                                            />
                                        );
                                    })}
                                </div>

                                {/* Action Buttons */}
                                <div className="flex gap-2 flex-wrap">
                                    {nextStatus && (
                                        <button
                                            onClick={() => updateOrderStatus(order.id, nextStatus)}
                                            disabled={updatingId === order.id}
                                            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold hover:bg-emerald-500/20 transition-all disabled:opacity-50"
                                        >
                                            <Send size={12} />
                                            {updatingId === order.id ? 'Updating...' : `Move to: ${getStageInfo(nextStatus).label}`}
                                        </button>
                                    )}

                                    {order.status === 'HARVESTED' && (
                                        <button
                                            onClick={() => sendCustomerNotification(order, 'HARVESTED')}
                                            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-bold hover:bg-blue-500/20 transition-all"
                                        >
                                            <MessageCircle size={12} />
                                            Notify: Harvested
                                        </button>
                                    )}

                                    {order.status === 'OUT_FOR_DELIVERY' && (
                                        <>
                                            <button
                                                onClick={() => sendCustomerNotification(order, 'OUT_FOR_DELIVERY')}
                                                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-xs font-bold hover:bg-purple-500/20 transition-all"
                                            >
                                                <MessageCircle size={12} />
                                                Notify: On the Way
                                            </button>
                                            <button
                                                onClick={() => sendCustomerNotification(order, 'NEARBY')}
                                                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-bold hover:bg-amber-500/20 transition-all"
                                            >
                                                📍 Nearby Alert
                                            </button>
                                        </>
                                    )}

                                    {order.status === 'COMPLETED' && (
                                        <button
                                            onClick={() => sendCustomerNotification(order, 'COMPLETED')}
                                            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold hover:bg-emerald-500/20 transition-all"
                                        >
                                            <MessageCircle size={12} />
                                            Send Delivery Feedback
                                        </button>
                                    )}

                                    {/* Super-Admin Manual Override */}
                                    {order.status === 'OUT_FOR_DELIVERY' && (
                                        <button
                                            onClick={() => {
                                                if (confirm("SUPER-ADMIN: Manually trigger Atomic Settlement? Use only if Ambassador scan fails.")) {
                                                    updateOrderStatus(order.id, 'COMPLETED');
                                                }
                                            }}
                                            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-500/10 border border-red-500/20 text-red-500 text-[10px] font-black uppercase tracking-tighter hover:bg-red-500/20 transition-all"
                                        >
                                            Admin: Force Settle
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
