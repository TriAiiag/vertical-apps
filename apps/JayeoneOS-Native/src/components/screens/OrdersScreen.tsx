import { useState, useCallback, useEffect } from 'react';
import { Package, RefreshCw, AlertCircle, IndianRupee, Calendar } from 'lucide-react';
import { useAuthenticatedFetch } from '../../hooks/useAuthenticatedFetch';
import { PAYMENT_STATUS_LABELS, PaymentStatus } from '@jayeone/shared-logic';

// r133 (#103): /api/farmer/orders has been live in the gateway for months —
// privacy-safe (masked customer names, no address/phone) — but no screen
// ever consumed it. This is that screen. Payment labels come from the new
// shared payment contract (@jayeone/shared-logic payment.ts).

const GATEWAY_URL = import.meta.env.VITE_GATEWAY_URL;
if (!GATEWAY_URL && import.meta.env.PROD)
    throw new Error('VITE_GATEWAY_URL must be set in production');
const GATEWAY = GATEWAY_URL || 'http://localhost:3000';

interface FarmerOrderItem {
    name: string;
    quantity: number;
    priceLocked: number; // paise
}

interface FarmerOrder {
    id: string;
    customerDisplay: string; // masked, e.g. "R***"
    status: string;
    paymentMethod: string;
    paymentStatus: string;
    totalAmount: number; // paise
    createdAt: string;
    items: FarmerOrderItem[];
}

const ORDER_STATUS_BADGES: Record<string, string> = {
    PENDING_HARVEST: 'bg-amber-100 text-amber-800',
    IN_VERIFICATION: 'bg-blue-100 text-blue-800',
    HARVESTED: 'bg-sky-100 text-sky-800',
    OUT_FOR_DELIVERY: 'bg-purple-100 text-purple-800',
    COMPLETED: 'bg-emerald-100 text-emerald-800',
    CANCELLED: 'bg-red-100 text-red-800'
};

function rupees(paise: number): string {
    return `\u20B9${(paise / 100).toFixed(0)}`;
}

function paymentLabel(status: string): string {
    return PAYMENT_STATUS_LABELS[status as PaymentStatus] || status;
}

export function OrdersScreen() {
    const [orders, setOrders] = useState<FarmerOrder[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const authFetch = useAuthenticatedFetch();

    const loadOrders = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await authFetch(`${GATEWAY}/api/farmer/orders`);
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || `HTTP ${res.status}`);
            }
            setOrders(data.orders || []);
        } catch (e: any) {
            setError(e.message || 'Could not load orders.');
        } finally {
            setLoading(false);
        }
    }, [authFetch]);

    useEffect(() => { loadOrders(); }, [loadOrders]);

    return (
        <div className="px-4 py-5 space-y-4">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-ink font-bold text-lg">My Orders</h2>
                    <p className="text-ink-muted text-xs">Orders containing your produce</p>
                </div>
                <button
                    onClick={loadOrders}
                    disabled={loading}
                    className="p-2 rounded-lg bg-emerald-50 text-emerald-600 disabled:opacity-50"
                    aria-label="Refresh orders"
                >
                    <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            {error && (
                <div className="rounded-2xl bg-red-50 border border-red-100 p-4 flex items-start gap-3">
                    <AlertCircle size={18} className="text-red-500 mt-0.5" />
                    <div>
                        <p className="text-red-700 font-semibold text-sm">Could not load orders</p>
                        <p className="text-red-600 text-xs mt-0.5">{error}</p>
                        <button onClick={loadOrders} className="mt-2 text-xs font-bold text-red-700 underline">
                            Try again
                        </button>
                    </div>
                </div>
            )}

            {!error && orders.length === 0 && !loading && (
                <div className="rounded-2xl bg-white border border-black/5 p-8 text-center">
                    <Package size={32} className="mx-auto text-ink-muted/40" />
                    <p className="text-ink font-semibold text-sm mt-3">No orders yet</p>
                    <p className="text-ink-muted text-xs mt-1">
                        When customers order your produce, the orders appear here.
                    </p>
                </div>
            )}

            {orders.map((o) => (
                <div key={o.id} className="rounded-2xl bg-white border border-black/5 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-ink-muted">
                            {o.customerDisplay}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${ORDER_STATUS_BADGES[o.status] || 'bg-neutral-100 text-neutral-700'}`}>
                            {o.status.replaceAll('_', ' ')}
                        </span>
                    </div>

                    <div className="space-y-1">
                        {o.items.map((it, i) => (
                            <div key={i} className="flex justify-between text-sm">
                                <span className="text-ink">{it.name} × {it.quantity}</span>
                                <span className="text-ink-muted">{rupees(it.priceLocked * it.quantity)}</span>
                            </div>
                        ))}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-black/5">
                        <div className="flex items-center gap-1.5 text-ink-muted text-[11px]">
                            <Calendar size={11} />
                            {new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                                {paymentLabel(o.paymentStatus)}
                            </span>
                            <span className="flex items-center font-black text-ink text-sm">
                                <IndianRupee size={13} />{(o.totalAmount / 100).toFixed(0)}
                            </span>
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}
