import { useState, useCallback, useEffect } from 'react';
import { Package, RefreshCw, AlertCircle, IndianRupee, Calendar } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuthenticatedFetch } from '../../hooks/useAuthenticatedFetch';
import { PAYMENT_STATUS_LABELS, PaymentStatus } from '@jayeone/shared-logic';

// r133 (#103): /api/farmer/orders has been live in the gateway for months —
// privacy-safe (masked customer names, no address/phone) — but no screen
// ever consumed it. This is that screen. Payment labels come from the new
// shared payment contract (@jayeone/shared-logic payment.ts).
//
// Panel-F r133 revisions: Telugu-first labels (app convention), 401 gets a
// session-expired message instead of a retry loop that can never succeed,
// the money figure is THIS farmer's subtotal (not the whole-order total a
// multi-farmer order would misleadingly show), and payment pills are
// colored by state instead of always-green.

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
    totalAmount: number; // paise (WHOLE order — may include other farmers' items + tip)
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

// Money-state coloring: only genuinely-good states are green.
const PAYMENT_PILL_GOOD = new Set([PaymentStatus.PAID, PaymentStatus.COD_PAID]);
const PAYMENT_PILL_BAD = new Set([PaymentStatus.FAILED, PaymentStatus.REFUNDED, PaymentStatus.REFUND_INITIATED]);

function paymentPillClass(status: string): string {
    if (PAYMENT_PILL_GOOD.has(status as PaymentStatus)) return 'bg-emerald-50 text-emerald-700';
    if (PAYMENT_PILL_BAD.has(status as PaymentStatus)) return 'bg-red-50 text-red-600';
    return 'bg-amber-50 text-amber-700';
}

function paymentLabel(status: string): string {
    return PAYMENT_STATUS_LABELS[status as PaymentStatus] || status;
}

/** This farmer's earnings for the order — the route returns ONLY their items. */
function farmerSubtotalPaise(o: FarmerOrder): number {
    return o.items.reduce((sum, it) => sum + it.priceLocked * it.quantity, 0);
}

export function OrdersScreen() {
    const { t } = useTranslation();
    const [orders, setOrders] = useState<FarmerOrder[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [sessionExpired, setSessionExpired] = useState(false);
    const authFetch = useAuthenticatedFetch();

    const loadOrders = useCallback(async () => {
        setLoading(true);
        setError(null);
        setSessionExpired(false);
        try {
            const res = await authFetch(`${GATEWAY}/api/farmer/orders`);
            if (res.status === 401) {
                // ~1h token expiry with no refresh lane (r128 deferred):
                // retrying cannot succeed — say so instead of looping.
                setSessionExpired(true);
                setOrders([]);
                return;
            }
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
                    <h2 className="text-ink font-bold text-lg">{t('orders.title', 'నా ఆర్డర్లు')}</h2>
                    <p className="text-ink-muted text-xs">{t('orders.subtitle', 'మీ పంటతో కూడిన ఆర్డర్లు')}</p>
                </div>
                <button
                    onClick={loadOrders}
                    disabled={loading}
                    className="p-2 rounded-lg bg-emerald-50 text-emerald-600 disabled:opacity-50"
                    aria-label={t('orders.refresh', 'రిఫ్రెష్')}
                >
                    <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            {sessionExpired && (
                <div className="rounded-2xl bg-amber-50 border border-amber-100 p-4 flex items-start gap-3">
                    <AlertCircle size={18} className="text-amber-500 mt-0.5" />
                    <div>
                        <p className="text-amber-800 font-semibold text-sm">{t('orders.sessionExpiredTitle', 'సెషన్ గడువు ముగింది')}</p>
                        <p className="text-amber-700 text-xs mt-0.5">
                            {t('orders.sessionExpiredBody', 'దయచేసి లాగ్ అవుట్ చేసి మళ్లీ లాగిన్ అవ్వండి (పైన ఉన్న బటన్).')}
                        </p>
                    </div>
                </div>
            )}

            {error && !sessionExpired && (
                <div className="rounded-2xl bg-red-50 border border-red-100 p-4 flex items-start gap-3">
                    <AlertCircle size={18} className="text-red-500 mt-0.5" />
                    <div>
                        <p className="text-red-700 font-semibold text-sm">{t('orders.errorTitle', 'ఆర్డర్లు లోడ్ కాలేదు')}</p>
                        <p className="text-red-600 text-xs mt-0.5">{error}</p>
                        <button onClick={loadOrders} className="mt-2 text-xs font-bold text-red-700 underline">
                            {t('orders.tryAgain', 'మళ్లీ ప్రయత్నించండి')}
                        </button>
                    </div>
                </div>
            )}

            {!error && !sessionExpired && orders.length === 0 && !loading && (
                <div className="rounded-2xl bg-white border border-black/5 p-8 text-center">
                    <Package size={32} className="mx-auto text-ink-muted/40" />
                    <p className="text-ink font-semibold text-sm mt-3">{t('orders.emptyTitle', 'ఇంకా ఆర్డర్లు లేవు')}</p>
                    <p className="text-ink-muted text-xs mt-1">
                        {t('orders.emptyBody', 'కస్టమర్లు మీ పంట ఆర్డర్ చేసినప్పుడు, ఆర్డర్లు ఇక్కడ కనిపిస్తాయి.')}
                    </p>
                </div>
            )}

            {orders.map((o) => {
                const subtotal = farmerSubtotalPaise(o);
                return (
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
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${paymentPillClass(o.paymentStatus)}`}>
                                {paymentLabel(o.paymentStatus)}
                            </span>
                            <span className="flex items-center font-black text-ink text-sm" title={t('orders.yourItems', 'మీ పంట విలువ')}>
                                <IndianRupee size={13} />{(subtotal / 100).toFixed(0)}
                            </span>
                        </div>
                    </div>
                </div>
                );
            })}
        </div>
    );
}

function rupees(paise: number): string {
    return `\u20B9${(paise / 100).toFixed(0)}`;
}
