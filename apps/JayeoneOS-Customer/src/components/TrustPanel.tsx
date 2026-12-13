import React from 'react';
import { ShieldCheck, Clock, Package, Award, Info } from 'lucide-react';

/**
 * R346 Batch A (T4 trust pass, R345 D1–D5) — TrustPanel.
 *
 * The panel previously fabricated its entire contents (R345 D1–D5):
 * hardcoded source-farm / verification-source / freshness strings, a grade
 * derived from the LOGISTICS stage (delivery → 'A', else 'B'), and
 * order-creation time relabeled as a verification timestamp. The
 * /api/orders/status contract carries no provenance data (id, status,
 * total_amount, created_at only), so per Chair R346 §2D this is now a
 * NEUTRAL, evidence-grounded order-status panel:
 *
 * - Real order id, real status label, order-creation time labeled
 *   "Order Placed" (what it actually records).
 * - No grade at all — stage changes cannot create grades.
 * - Farmer rating preserved (honest "New Farmer" state when absent).
 * - The AI non-lab disclaimer is preserved.
 * - Props that no verified data path can supply are gone rather than
 *   defaulted.
 */

interface TrustPanelProps {
    orderId?: string;
    statusLabel: string;
    placedAt: string;
    rating?: number | null;
    reviewCount?: number;
}

export const TrustPanel: React.FC<TrustPanelProps> = ({
    orderId,
    statusLabel,
    placedAt,
    rating,
    reviewCount,
}) => {
    return (
        <div className="bg-stone-50 rounded-3xl p-6 border border-stone-100 space-y-6">
            <div className="flex justify-between items-start">
                <div className="space-y-1">
                    <p className="text-[10px] font-black uppercase tracking-widest text-stone-400">Order Status</p>
                    <h3 className="text-xl font-bold text-stone-900">{statusLabel}</h3>
                    {orderId && (
                        <p className="text-xs text-stone-400 font-mono">Order #{orderId.slice(0, 8).toUpperCase()}</p>
                    )}
                </div>
                <div className="w-12 h-12 rounded-2xl flex items-center justify-center bg-emerald-50 text-emerald-600 shadow-sm">
                    <Package size={20} />
                </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-stone-400">
                        <Clock size={12} />
                        <span className="text-[9px] font-black uppercase tracking-widest">Order Placed</span>
                    </div>
                    <p className="text-xs font-bold">{placedAt}</p>
                </div>
                <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-stone-400">
                        <Award size={12} />
                        <span className="text-[9px] font-black uppercase tracking-widest">Current Stage</span>
                    </div>
                    <p className="text-xs font-bold">{statusLabel}</p>
                </div>
                <div className="space-y-1 col-span-2 pt-2 border-t border-stone-200/60">
                    <div className="flex items-center justify-between">
                        <span className="text-[9px] font-black uppercase tracking-widest text-stone-400">రైతు రేటింగ్ (Farmer Rating)</span>
                        {rating === null || rating === undefined || reviewCount === 0 ? (
                            <span className="text-xs font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200/60">
                                కొత్త రైతు (New Farmer)
                            </span>
                        ) : (
                            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200/60">
                                ★ {Number(rating).toFixed(1)} ({reviewCount} reviews)
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-stone-100 flex gap-3 items-start">
                <ShieldCheck className="text-emerald-500 mt-0.5" size={16} />
                <p className="text-[10px] text-stone-500 leading-relaxed font-medium">
                    This batch was reviewed by the Jayeone AI arbiter using the farmer&apos;s submitted photos and field logs. It is an AI assessment — not a laboratory test or a certification.
                </p>
            </div>

            <div className="flex items-center gap-1.5 text-stone-300">
                <Info size={10} />
                <span className="text-[9px] font-black uppercase tracking-widest text-stone-400">
                    Product scan details available on the tracking page
                </span>
            </div>
        </div>
    );
};
