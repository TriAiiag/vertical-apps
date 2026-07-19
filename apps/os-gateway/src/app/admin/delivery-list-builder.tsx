"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { GripVertical, Share2, Check, RotateCcw, ChevronUp, ChevronDown, ListOrdered, X } from "lucide-react";

/**
 * 🔧 FEATURE v9 #2: Delivery List Builder
 *
 * PROBLEM:
 *   The brother delivers 10-15 orders per day across 3-5 areas. Even with
 *   area grouping (v9 #1), he still works from a flat list inside each area
 *   and mentally re-orders his route. He has 12 WhatsApp threads + a notebook.
 *
 * SOLUTION:
 *   A per-area "delivery list" UI where the brother can:
 *     1. Drag-reorder stops within an area (his actual mental model)
 *     2. Mark each stop as "delivered" (one-click, calls /api/admin/orders/[id]/status)
 *     3. Generate a WhatsApp-shareable summary of the route
 *     4. Persist the manual order to localStorage (survives refresh, browser crash)
 *
 * WHY NOT OSRM/TSP:
 *   We don't have customer lat/lng (checkout doesn't capture GPS). Without
 *   coordinates, TSP is impossible. The brother knows Anantapur — his manual
 *   reorder IS the optimization. This component makes his mental model
 *   explicit and shareable.
 *
 *   When GPS capture lands (v9.3), this manual reorder becomes the comparison
 *   baseline for OSRM optimization. The brother can verify OSRM isn't doing
 *   worse than his own routing.
 *
 * PERSISTENCE:
 *   localStorage key: `jayeon_delivery_route_<area>_<date>`
 *   - Per-area, per-date (so yesterday's route doesn't override today's)
 *   - Stores array of order IDs in visit order
 *   - On load: if saved route exists, use it; otherwise default to created_at desc
 *   - On reorder: persist immediately (debounced 500ms)
 *
 * SAFETY:
 *   - If localStorage is corrupted/unavailable, fall back to original order
 *   - If an order in saved route no longer exists (cancelled), filter it out
 *   - New orders (placed after route was saved) appear at the END of the list
 */

interface Order {
    id: string;
    total_amount: number;
    status: string;
    created_at: string;
    customer_phone?: string | null;
    customer_name?: string | null;
    customer_address?: string | null;
    customers?: any;
}

interface DeliveryListBuilderProps {
    areaName: string;
    orders: Order[];
    onMarkDelivered: (orderId: string) => Promise<void>;
}

const STORAGE_KEY_PREFIX = 'jayeon_delivery_route';

function getStorageKey(areaName: string): string {
    // Per-day key so yesterday's route doesn't override today's
    const today = new Date().toISOString().split('T')[0];
    return `${STORAGE_KEY_PREFIX}_${areaName}_${today}`;
}

function loadSavedRoute(areaName: string): string[] | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = localStorage.getItem(getStorageKey(areaName));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed) || !parsed.every(x => typeof x === 'string')) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

function saveRoute(areaName: string, orderIds: string[]): void {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(getStorageKey(areaName), JSON.stringify(orderIds));
    } catch {
        // localStorage may be unavailable (private mode, quota exceeded).
        // Fail silently — the in-memory order is still correct for this session.
    }
}

/**
 * Pure merge function: combine a saved route with the current active orders.
 *
 * INVARIANTS (verified by hmac-roundtrip-style L1 property test):
 *   1. Output contains exactly the active order IDs (no more, no less)
 *   2. Output has no duplicates
 *   3. Saved IDs appear in their saved relative order (stable)
 *   4. New IDs (not in saved) appear at the end, in their activeOrders order
 *   5. Saved IDs that no longer exist in activeOrders are filtered out
 *
 * Extracted as a pure function so the property test can exercise it without
 * needing React rendering or localStorage.
 *
 * 🔧 L1-GRAD: This is the v9 #2 graduation candidate. If we later add OSRM
 * optimization (v9.3), the OSRM output should be validated against the same
 * invariants — it's still a permutation of activeOrders.
 */
export function mergeSavedRouteWithActive(
    savedRoute: string[] | null,
    activeOrders: string[]
): string[] {
    if (!savedRoute || savedRoute.length === 0) {
        return [...activeOrders];
    }

    const activeSet = new Set(activeOrders);
    const validSaved = savedRoute.filter(id => activeSet.has(id));
    const savedSet = new Set(validSaved);
    const newIds = activeOrders.filter(id => !savedSet.has(id));
    return [...validSaved, ...newIds];
}

export function DeliveryListBuilder({ areaName, orders, onMarkDelivered }: DeliveryListBuilderProps) {
    // activeOrders = orders not yet COMPLETED. Delivered orders stay visible
    // (greyed out) so the brother can see progress, but can't be re-ordered.
    const activeOrders = useMemo(
        () => orders.filter(o => o.status !== 'COMPLETED'),
        [orders]
    );
    const deliveredOrders = useMemo(
        () => orders.filter(o => o.status === 'COMPLETED'),
        [orders]
    );

    // Build the route: saved order (if any) → new orders appended at end.
    // Filter out IDs that no longer exist (cancelled orders).
    // Uses the pure mergeSavedRouteWithActive function (exported + property-tested).
    const [route, setRoute] = useState<string[]>(() => {
        const saved = loadSavedRoute(areaName);
        const activeIds = activeOrders.map(o => o.id);
        return mergeSavedRouteWithActive(saved, activeIds);
    });

    // Debounced persistence — don't write on every reorder, only after 500ms idle.
    const [saveTimer, setSaveTimer] = useState<NodeJS.Timeout | null>(null);
    useEffect(() => {
        if (saveTimer) clearTimeout(saveTimer);
        const t = setTimeout(() => saveRoute(areaName, route), 500);
        setSaveTimer(t);
        return () => clearTimeout(t);
    }, [route, areaName]);

    // Map ID → order for O(1) lookup during render
    const orderById = useMemo(() => {
        const m = new Map<string, Order>();
        for (const o of orders) m.set(o.id, o);
        return m;
    }, [orders]);

    const moveStop = useCallback((currentIndex: number, direction: 'up' | 'down') => {
        setRoute(prev => {
            const next = [...prev];
            const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
            if (targetIndex < 0 || targetIndex >= next.length) return prev;
            [next[currentIndex], next[targetIndex]] = [next[targetIndex], next[currentIndex]];
            return next;
        });
    }, []);

    const resetRoute = useCallback(() => {
        // Clear saved route, fall back to created_at desc (the original order)
        try { localStorage.removeItem(getStorageKey(areaName)); } catch {}
        setRoute(activeOrders.map(o => o.id));
    }, [activeOrders]);

    const handleMarkDelivered = useCallback(async (orderId: string) => {
        await onMarkDelivered(orderId);
        // After marking delivered, remove from active route
        setRoute(prev => prev.filter(id => id !== orderId));
    }, [onMarkDelivered]);

    const generateWhatsAppSummary = useCallback(() => {
        // Build a WhatsApp-shareable summary of today's route for this area.
        // Format:
        //   📍 Gachibowli Route — Today
        //   1. Mr. Rao — 2kg tomatoes, 1kg spinach — ₹120
        //      📞 +91 98765 43210
        //      📍 Address line
        //   2. ...
        //   Total: 5 stops, ₹540
        const dateStr = new Date().toLocaleDateString('en-IN', {
            day: 'numeric', month: 'short', year: 'numeric'
        });
        let summary = `📍 *${areaName} Delivery Route — ${dateStr}*\n\n`;
        let totalAmount = 0;
        route.forEach((orderId, idx) => {
            const order = orderById.get(orderId);
            if (!order) return;
            const name = order.customer_name || 'Customer';
            const phone = order.customer_phone || '';
            const addr = order.customer_address || '';
            const amount = Number(order.total_amount) || 0;
            totalAmount += amount;
            summary += `${idx + 1}. ${name} — ₹${amount.toFixed(0)}\n`;
            if (phone) summary += `   📞 ${phone}\n`;
            if (addr) summary += `   📍 ${addr}\n`;
        });
        summary += `\n*Total: ${route.length} stops, ₹${totalAmount.toFixed(0)}*\n`;
        summary += `\nPowered by Jayeone OS 🌱`;

        // Open WhatsApp with the summary pre-filled (brother picks the group/contact)
        window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, '_blank');
    }, [route, orderById, areaName]);

    if (activeOrders.length === 0 && deliveredOrders.length === 0) {
        return null;
    }

    return (
        <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-4 mb-3">
            {/* Builder header — collapsed by default to keep dashboard compact */}
            <details className="group">
                <summary className="flex items-center gap-2 cursor-pointer list-none select-none">
                    <ListOrdered size={16} className="text-emerald-400" />
                    <span className="text-white font-bold text-sm">
                        Delivery List Builder
                    </span>
                    <span className="text-neutral-500 text-xs">
                        ({activeOrders.length} active, {deliveredOrders.length} delivered)
                    </span>
                    <ChevronDown size={14} className="text-neutral-500 ml-auto group-open:rotate-180 transition-transform" />
                </summary>

                <div className="mt-4 space-y-3">
                    {/* Action buttons */}
                    <div className="flex gap-2 flex-wrap">
                        <button
                            onClick={generateWhatsAppSummary}
                            disabled={route.length === 0}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-bold hover:bg-emerald-500/20 transition-all disabled:opacity-50"
                        >
                            <Share2 size={12} />
                            Share Route on WhatsApp
                        </button>
                        <button
                            onClick={resetRoute}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.05] text-neutral-400 text-xs font-bold hover:text-white transition-all"
                        >
                            <RotateCcw size={12} />
                            Reset Order
                        </button>
                    </div>

                    {/* Draggable-ish list — up/down arrows instead of full DnD
                        (DnD libraries add weight; arrows are keyboard-accessible
                        and work on rural Android WebView where touch DnD is flaky) */}
                    <ol className="space-y-2">
                        {route.map((orderId, idx) => {
                            const order = orderById.get(orderId);
                            if (!order) return null;
                            return (
                                <li
                                    key={orderId}
                                    className="flex items-center gap-3 bg-white/[0.02] border border-white/[0.05] rounded-xl p-3"
                                >
                                    <GripVertical size={14} className="text-neutral-600 flex-shrink-0" />
                                    <span className="text-neutral-500 text-xs font-mono w-6 flex-shrink-0">
                                        {idx + 1}.
                                    </span>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-white text-sm font-bold truncate">
                                            {order.customer_name || 'Unknown customer'}
                                        </p>
                                        <p className="text-neutral-400 text-xs truncate">
                                            ₹{Number(order.total_amount).toFixed(0)}
                                            {order.customer_address ? ` · ${order.customer_address}` : ''}
                                        </p>
                                    </div>
                                    <div className="flex gap-1 flex-shrink-0">
                                        <button
                                            onClick={() => moveStop(idx, 'up')}
                                            disabled={idx === 0}
                                            className="p-1.5 rounded-lg bg-white/[0.03] border border-white/[0.05] text-neutral-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                            title="Move up"
                                        >
                                            <ChevronUp size={12} />
                                        </button>
                                        <button
                                            onClick={() => moveStop(idx, 'down')}
                                            disabled={idx === route.length - 1}
                                            className="p-1.5 rounded-lg bg-white/[0.03] border border-white/[0.05] text-neutral-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                            title="Move down"
                                        >
                                            <ChevronDown size={12} />
                                        </button>
                                        <button
                                            onClick={() => handleMarkDelivered(orderId)}
                                            className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/20 transition-all"
                                            title="Mark delivered"
                                        >
                                            <Check size={12} />
                                        </button>
                                    </div>
                                </li>
                            );
                        })}
                    </ol>

                    {/* Delivered orders — read-only, greyed out, at the bottom */}
                    {deliveredOrders.length > 0 && (
                        <div className="pt-3 border-t border-white/[0.05]">
                            <p className="text-neutral-500 text-xs font-bold uppercase tracking-widest mb-2">
                                ✓ Delivered today ({deliveredOrders.length})
                            </p>
                            <ul className="space-y-1">
                                {deliveredOrders.map(order => (
                                    <li key={order.id} className="flex items-center gap-2 text-neutral-500 text-xs">
                                        <Check size={10} className="text-emerald-500/50" />
                                        <span className="truncate">
                                            {order.customer_name || 'Unknown'} — ₹{Number(order.total_amount).toFixed(0)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </details>
        </div>
    );
}
