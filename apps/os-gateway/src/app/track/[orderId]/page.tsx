"use client"
import { useEffect, useState } from "react";
import { ArrowLeft, Phone, ShieldCheck, Search, Terminal } from "lucide-react";
import Link from "next/link";
import { getSupabase } from "../../../lib/supabase";
import { OrderProofPanel, OrderTimeline, TrackOrderView } from "../../../components/track/order-proof-panel";
import { queryBatchIntelligence, NLPResponse } from "../../../lib/mediator";

/**
 * R346 Batch A (T4 trust pass) — order tracking page.
 *
 * Truth purge per Chair R346 §2B (R345 findings B1–B7, A2). Removed from
 * the pre-R346 page (exact strings are pinned by
 * src/__tests__/r346/track-page-truth-source.test.ts, which fails if any
 * of them reappear anywhere in this file):
 * - the hardcoded farm/shed identities and fixed harvest/packing times
 *   (B1/B2), the chemical-free certificate copy (B3), the elapsed-time
 *   cold-chain claims (B4), the created_at-as-harvest-timestamp proxy
 *   (B5), the customer-reachable simulation mode and its fabricated
 *   weather alert (B6), and the one-image triplicated spin (B7), plus the
 *   fabricated numeric confidence default (A2).
 * - The order's created_at is now labeled as what it is: the time the
 *   order was placed.
 * - The proof sections render from real fields only (scan ref, AI
 *   confidence — null-gated, scan photo, acoustic note, last_scan_at) via
 *   the extracted OrderProofPanel; the logistics timeline via
 *   OrderTimeline. The Field Intelligence Q&A (mediator.ts) is P1 finding H
 *   — deliberately UNCHANGED in this Batch A branch.
 */

interface Order {
    id: string;
    total_amount: number;
    status: string;
    eco_packaging_fee: number;
    created_at: string;
    delivery_type?: string;
}

export default function TrackOrderPage({ params }: { params: Promise<{ orderId: string }> }) {
    const [order, setOrder] = useState<Order | null>(null);
    const [proof, setProof] = useState<TrackOrderView | null>(null);
    const [loading, setLoading] = useState(true);
    const [orderId, setOrderId] = useState<string>('');
    const [query, setQuery] = useState('');
    const [isScanning, setIsScanning] = useState(false);
    const [nlpResponse, setNlpResponse] = useState<NLPResponse | null>(null);
    const [isCancelling, setIsCancelling] = useState(false);
    const [cancelError, setCancelError] = useState("");

    const handleCancelOrder = async () => {
        if (!confirm("Are you sure you want to cancel this order?")) return;
        setIsCancelling(true);
        setCancelError("");
        try {
            const supabase = getSupabase();
            const { data: { session } } = await supabase.auth.getSession();
            const phone = session?.user?.phone;

            if (!phone) {
                setCancelError("Authentication required");
                return;
            }

            const res = await fetch(`/api/orders/${orderId}/cancel`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone })
            });
            const data = await res.json();
            if (data.success) {
                fetchOrder(orderId);
            } else {
                setCancelError(data.error || "Could not cancel the order.");
            }
        } catch (e) {
            console.error('[Track] Cancel error:', e);
            setCancelError("Something went wrong. Please try again.");
        } finally {
            setIsCancelling(false);
        }
    };

    useEffect(() => {
        params.then(({ orderId: id }) => {
            setOrderId(id);
            fetchOrder(id);
        });
    }, [params]);

    const fetchOrder = async (id: string) => {
        const supabase = getSupabase();

        // Fetch order with items and product details
        const { data: orderData, error: orderError } = await supabase
            .from('orders')
            .select(`
                *,
                order_items (
                    id,
                    quantity,
                    price_locked,
                    products (
                        id,
                        name,
                        image,
                        purity_score,
                        acoustic_note,
                        last_decision_id,
                        last_scan_at
                    )
                )
            `)
            .eq('id', id)
            .single();

        if (!orderError && orderData) {
            const firstProduct = (orderData.order_items?.[0] as any)?.products;

            setOrder({
                ...(orderData as any),
            });

            // Proof fields render ONLY from what the product's real records
            // carry. confidence (purity_score) is null-gated — never a
            // fabricated numeric default (R345 A2).
            setProof({
                master_crate_id: firstProduct?.last_decision_id
                    ? `SCAN-${firstProduct.last_decision_id.slice(0, 8).toUpperCase()}`
                    : null,
                ai_confidence: firstProduct?.purity_score ?? null,
                scouting_image: firstProduct?.image ?? null,
                acoustic_note: firstProduct?.acoustic_note ?? null,
                product_name: firstProduct?.name ?? null,
                last_scan_at: firstProduct?.last_scan_at ?? null,
            });
        }
        setLoading(false);
    };

    const handleQuery = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!query.trim()) return;
        setIsScanning(true);
        setNlpResponse(null);
        const res = await queryBatchIntelligence(query, {
            master_purity_score: proof?.ai_confidence ?? undefined,
        });
        setNlpResponse(res);
        setIsScanning(false);
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
                <div className="animate-pulse text-neutral-500">Loading order...</div>
            </div>
        );
    }

    if (!order) {
        return (
            <div className="min-h-screen bg-neutral-950 flex items-center justify-center text-neutral-400 p-6">
                <div className="text-center">
                    <p className="text-5xl mb-4">📦</p>
                    <h1 className="text-2xl font-bold text-white mb-2">Order Not Found</h1>
                    <p className="mb-6 text-sm">This order may not exist yet or the ID is incorrect.</p>
                    <Link href="/store" className="px-6 py-3 rounded-full bg-emerald-500 text-black font-bold hover:bg-emerald-400 transition-all">
                        Back to Store
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-white pb-32 relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-900/10 via-neutral-950 to-neutral-950 pointer-events-none" />

            {/* Header */}
            <div className="sticky top-0 w-full bg-neutral-950/60 border-b border-white/10 backdrop-blur-2xl py-4 px-6 sm:px-8 flex justify-between items-center z-50">
                <Link href="/account" className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group">
                    <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="text-xs font-semibold tracking-widest uppercase">My Orders</span>
                </Link>
                <span className="text-sm font-light text-neutral-400 tracking-wide">
                    Order #{orderId.slice(0, 8).toUpperCase()}
                </span>
            </div>

            <main className="z-10 max-w-lg mx-auto mt-8 px-6 relative">
                {/* Order Summary Card */}
                <div className="bg-white/[0.03] border border-white/10 backdrop-blur-xl rounded-3xl p-6 mb-8">
                    <div className="flex justify-between items-start">
                        <div>
                            <p className="text-3xl font-bold text-white">₹{(order.total_amount / 100).toFixed(2)}</p>
                            <p className="text-neutral-500 text-xs mt-1">
                                Order placed {new Date(order.created_at).toLocaleDateString('en-IN', {
                                    day: 'numeric', month: 'short', year: 'numeric',
                                    hour: '2-digit', minute: '2-digit'
                                })}
                            </p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                                <ShieldCheck size={12} className="text-emerald-400" />
                                <span className="text-[10px] text-emerald-400 font-bold tracking-wider uppercase">Farm Fresh</span>
                            </div>
                            {order.status === 'PENDING_HARVEST' && (
                                <button
                                    onClick={handleCancelOrder}
                                    disabled={isCancelling}
                                    className="text-[10px] text-red-400 font-bold uppercase tracking-widest px-3 py-1.5 border border-red-500/20 bg-red-500/10 rounded-full hover:bg-red-500/20 transition-all disabled:opacity-50"
                                >
                                    {isCancelling ? "Cancelling..." : "Cancel Order"}
                                </button>
                            )}
                            {order.status === 'CANCELLED' && (
                                <span className="text-[10px] text-red-400 font-bold uppercase tracking-widest px-3 py-1.5 border border-red-500/20 bg-red-500/10 rounded-full">
                                    Cancelled
                                </span>
                            )}
                            {cancelError && <p className="text-[10px] text-red-400">{cancelError}</p>}
                        </div>
                    </div>
                </div>

                {/* AI Scan Record — real scan fields only (R346 B) */}
                {proof && <OrderProofPanel order={proof} />}

                {/* Progress Timeline — genuine order status (R346 B) */}
                <div className="relative">
                    <OrderTimeline status={order.status} />
                </div>

                {/* ✨ The Jayeone Oracle (Phase 4.5) — P1 finding H: mediator
                    copy is deliberately unchanged in Batch A. */}
                <div className="mt-12 bg-black/40 border border-white/10 rounded-3xl p-6 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-6 opacity-5 pointer-events-none">
                        <Terminal size={100} />
                    </div>
                    <div className="relative z-10">
                        <h3 className="font-bold text-white flex items-center gap-2 mb-1">
                            <Search className="text-emerald-500" size={18} />
                            Field Intelligence
                        </h3>
                        <p className="text-neutral-500 text-xs mb-4">Ask our AI Mediator about this specific batch.</p>

                        <form onSubmit={handleQuery} className="relative">
                            <input
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="e.g. 'What is the AI scan confidence?' or 'Tell me about this order'"
                                className="w-full bg-white/5 border border-white/10 rounded-2xl py-3 pl-4 pr-12 text-sm text-white focus:outline-none focus:border-emerald-500/50 transition-all placeholder:text-neutral-600"
                            />
                            <button
                                type="submit"
                                disabled={isScanning || !query.trim()}
                                aria-label="Ask the AI mediator"
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-emerald-500 text-black rounded-xl hover:bg-emerald-400 transition-colors disabled:opacity-50 disabled:bg-neutral-800 disabled:text-neutral-500 flex items-center justify-center"
                            >
                                <ArrowLeft size={14} className="rotate-135" style={{ transform: "rotate(135deg)" }} />
                            </button>
                        </form>

                        {/* Scanner / Result */}
                        {(isScanning || nlpResponse) && (
                            <div className="mt-4 p-4 bg-black/60 rounded-2xl border border-white/5 font-mono text-sm relative overflow-hidden">
                                {isScanning ? (
                                    <div className="flex items-center gap-3 text-emerald-500">
                                        <div className="w-4 h-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                                        <span className="uppercase tracking-widest text-[10px] font-bold">Scanning Field Data...</span>
                                    </div>
                                ) : nlpResponse && (
                                    <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                                        <p className="text-emerald-400 font-bold mb-1">{nlpResponse.data}</p>
                                        <p className="text-neutral-500 text-[10px] uppercase tracking-widest border-t border-white/10 pt-2 mt-2 inline-block">Source: {nlpResponse.context}</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Help Section — Truth Pass: honest state when no support
                    number is configured (was a fake 919999999999 link). */}
                <div className="mt-8 bg-white/[0.02] border border-white/[0.05] rounded-2xl p-5">
                    <p className="text-neutral-400 text-sm mb-3">Need help with your order?</p>
                    {process.env.NEXT_PUBLIC_FARMER_WHATSAPP ? (
                        <a
                            href={`https://wa.me/${process.env.NEXT_PUBLIC_FARMER_WHATSAPP}?text=${encodeURIComponent(`Hi! I need help with my order #${orderId.slice(0, 8).toUpperCase()}`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold hover:bg-emerald-500/20 transition-all w-fit"
                        >
                            <Phone size={14} />
                            Chat on WhatsApp
                        </a>
                    ) : (
                        <p className="text-neutral-500 text-xs">WhatsApp support is coming soon. Your order confirmation SMS/WhatsApp carries the order number.</p>
                    )}
                </div>
            </main>
        </div>
    );
}
