"use client"

import { useEffect, useState } from "react";
import { Package, Clock, Truck, CheckCircle, Send, RefreshCw, MessageCircle } from "lucide-react";
import { getSupabase } from "../../lib/supabase";

interface Order {
    id: string;
    total_amount: number;
    status: string;
    delivery_type: string;
    eco_packaging_fee: number;
    created_at: string;
    customer_phone?: string;
    customer_name?: string;
    customer_address?: string;
}

const ORDER_STAGES = [
    { key: "PENDING_HARVEST", label: "🌱 Pending", color: "text-amber-400 bg-amber-500/10 border-amber-500/20", icon: Clock },
    { key: "HARVESTED", label: "🥬 Harvested", color: "text-blue-400 bg-blue-500/10 border-blue-500/20", icon: Package },
    { key: "OUT_FOR_DELIVERY", label: "🚚 On the Way", color: "text-purple-400 bg-purple-500/10 border-purple-500/20", icon: Truck },
    { key: "COMPLETED", label: "✅ Delivered", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20", icon: CheckCircle },
];

const CUSTOMER_MESSAGES: Record<string, string> = {
    HARVESTED: "🥬 Great news! Your vegetables have been freshly harvested from Jayeone Farm and are being packed with care. Expected delivery within 24hrs.",
    OUT_FOR_DELIVERY: "🚚 Your Jayeone order is on its way! Our delivery partner has picked up your fresh vegetables. You'll receive them soon!",
    NEARBY: "📍 Almost there! Your Jayeone delivery is just minutes away. Please keep your phone handy!",
    COMPLETED: "✅ Delivered! Your fresh vegetables from Jayeone Farm have arrived. We hope you love the taste of nature! 🌿\n\nRate your experience: ⭐⭐⭐⭐⭐",
};

export function OrdersDashboard() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);
    const [updatingId, setUpdatingId] = useState<string | null>(null);

    const fetchOrders = async () => {
        setLoading(true);
        const supabase = getSupabase();
        const { data, error } = await supabase
            .from('orders')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(50);

        if (!error && data) {
            setOrders(data);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchOrders();
    }, []);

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
        const fullMessage = `*Jayeone Farms - Order Update*\n\n${message}\n\nOrder Total: ₹${order.total_amount.toFixed(2)}\n\nQuestions? Reply to this message.`;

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
        if (currentIndex < stages.length - 1) {
            return stages[currentIndex + 1];
        }
        return null;
    };

    const getStageInfo = (status: string) => {
        return ORDER_STAGES.find(s => s.key === status) || ORDER_STAGES[0];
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
                <button onClick={fetchOrders} className="flex-shrink-0 bg-white/[0.05] border border-white/10 rounded-2xl px-4 py-3 flex items-center gap-2 text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-all">
                    <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                    <span className="text-xs font-medium">Refresh</span>
                </button>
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

            {/* Orders List */}
            {loading ? (
                <div className="text-center py-12 text-neutral-500 animate-pulse">Loading orders...</div>
            ) : orders.length === 0 ? (
                <div className="text-center py-12">
                    <Package size={40} className="text-neutral-700 mx-auto mb-4" />
                    <p className="text-neutral-500 font-light">No orders yet. Share your store link!</p>
                </div>
            ) : (
                <div className="flex flex-col gap-4">
                    {orders.map((order) => {
                        const stage = getStageInfo(order.status);
                        const nextStatus = getNextStatus(order.status);
                        const StageIcon = stage.icon;

                        return (
                            <div key={order.id} className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5 hover:bg-white/[0.05] transition-colors">
                                {/* Top Row: Order Info + Status */}
                                <div className="flex justify-between items-start mb-3">
                                    <div>
                                        <p className="text-white font-bold text-lg">
                                            ₹{order.total_amount.toFixed(2)}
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
            )}
        </div>
    );
}
