"use client"

/**
 * R346 Batch A (T4 trust pass) — honest order-proof surfaces for the track
 * page, extracted from page.tsx so their RENDERED output is deterministically
 * testable (see src/__tests__/r346/track-proof-panel.test.tsx).
 *
 * What changed vs. the pre-R346 "Triple-Pulse Verification" (R345 B1–B7):
 * - No hardcoded farm/shed identities or harvest/packing times — the only
 *   timestamps shown are the real order `created_at` (labeled as such on the
 *   page) and, when present, the product's real `last_scan_at`.
 * - No chemical-free / growth-regulator / cold-chain claims — no temperature
 *   datum exists anywhere in the system.
 * - No customer-reachable simulation mode, no fabricated weather alerts
 *   (B6).
 * - No single-image triplicated spin presented as a 360° inspection — the
 *   scan photo renders once, as a photo (B7).
 * - Confidence (products.purity_score = Math.round(arbiter confidence)) is
 *   labeled as AI confidence and hidden entirely when null (the fabricated
 *   numeric default, R345 A2, is gone).
 * - New user-facing copy is Telugu-first with English secondary, per the
 *   repo non-negotiable; wording submitted for owner/native review in the
 *   R346 receipt (AI does not certify Telugu vernacular adequacy).
 */

import { ShieldCheck, CameraOff, ScanSearch, Leaf, Clock, Package, Truck, CheckCircle } from "lucide-react";

export interface TrackOrderView {
    master_crate_id?: string | null;
    ai_confidence?: number | null;
    scouting_image?: string | null;
    acoustic_note?: string | null;
    product_name?: string | null;
    last_scan_at?: string | null;
}

function ScanImage({ image, alt }: { image?: string | null; alt: string }) {
    if (image) {
        return (
            <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl overflow-hidden shrink-0 border border-white/5">
                <img src={image} alt={alt} className="w-full h-full object-cover" />
            </div>
        );
    }
    return (
        <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl shrink-0 border border-white/5 bg-neutral-900 flex flex-col items-center justify-center p-2 text-center">
            <CameraOff size={20} className="text-neutral-600 mb-1" />
            <span className="text-[9px] text-amber-400 font-medium">ప్రత్యక్ష చిత్రం లేదు</span>
            <span className="text-[8px] text-neutral-500">No Image</span>
        </div>
    );
}

export function OrderProofPanel({ order }: { order: TrackOrderView }) {
    const scanRef = order.master_crate_id ?? null;
    const confidence = order.ai_confidence ?? null;
    const scannedAt = order.last_scan_at
        ? new Date(order.last_scan_at).toLocaleDateString('en-IN', {
              day: 'numeric', month: 'short', year: 'numeric',
          })
        : null;

    return (
        <div className="mb-8 relative before:absolute before:inset-0 before:bg-gradient-to-b before:from-emerald-500/5 before:to-transparent before:rounded-3xl before:-z-10">
            <div className="flex items-center justify-between mb-6 px-2">
                <h3 className="font-bold text-white flex items-center gap-2">
                    <ShieldCheck className="text-emerald-500" />
                    {/* R346.1: Telugu-first with English secondary. Telugu
                        wording is AI-drafted and still requires owner /
                        qualified-human Telugu review before release. */}
                    AI స్కాన్ రికార్డు (AI Scan Record)
                </h3>
                <span className="font-mono text-emerald-400 text-[10px] font-black uppercase tracking-widest bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {scanRef ?? 'NO SCAN ON FILE'}
                </span>
            </div>

            <div className="space-y-4">
                {/* 1. The farmer's real scan photo */}
                <div className="bg-black/60 border border-white/10 rounded-3xl p-4 flex gap-4">
                    <ScanImage image={order.scouting_image} alt="Farmer's field scan" />
                    <div className="py-2">
                        <h4 className="text-emerald-400 font-bold text-sm tracking-wide flex items-center gap-2">
                            <ScanSearch size={14} />
                            1. పొలం స్కాన్ (Farm Scan)
                        </h4>
                        <p className="text-white text-xs font-bold mt-1">
                            {order.product_name ? `${order.product_name} — ` : ''}
                            రైతు పంపిన స్కాన్ ఫోటో
                        </p>
                        <p className="text-neutral-500 text-[10px] mt-2">
                            Photo captured during the farmer&apos;s AI field scan.
                            {scannedAt && ` Scanned ${scannedAt}.`}
                        </p>
                        {order.acoustic_note && (
                            <p className="text-neutral-400 text-[10px] mt-1 italic">
                                &quot;{order.acoustic_note}&quot;
                            </p>
                        )}
                    </div>
                </div>

                {/* 2. The real AI assessment — confidence or honest absence */}
                <div className="bg-black/60 border border-white/10 rounded-3xl p-4 flex gap-4">
                    <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl shrink-0 border border-white/5 bg-neutral-900/60 flex items-center justify-center">
                        <ShieldCheck size={28} className="text-emerald-500/70" />
                    </div>
                    <div className="py-2">
                        <h4 className="text-emerald-400 font-bold text-sm tracking-wide flex items-center gap-2">
                            2. AI మూల్యాంకనం (AI Assessment)
                        </h4>
                        {confidence !== null ? (
                            <>
                                <p className="text-white text-xs font-bold mt-1">
                                    AI confidence: {confidence}%
                                </p>
                                <p className="text-neutral-500 text-[10px] mt-2">
                                    Jayeone AI arbiter&apos;s model confidence for this scan.
                                </p>
                            </>
                        ) : (
                            <p className="text-amber-400 text-xs font-bold mt-1">
                                స్కాన్ డేటా రాలేదు · Awaiting scan data
                            </p>
                        )}
                        <p className="text-neutral-500 text-[10px] mt-2">
                            AI మూల్యాంకనం — ప్రయోగశాల పరీక్ష కాదు · An AI assessment, not a laboratory test.
                        </p>
                    </div>
                </div>

                {/* 3. The product photo — a photo, not a "360" spin */}
                <div className="bg-black/80 border border-emerald-500/20 rounded-3xl p-4 flex flex-col gap-4">
                    <div className="flex items-center justify-between px-2">
                        <h4 className="text-emerald-400 font-bold text-sm tracking-wide">
                            3. ఉత్పత్తి చిత్రం (Product Photo)
                        </h4>
                    </div>
                    {order.scouting_image ? (
                        <div className="rounded-2xl overflow-hidden border border-white/5">
                            <img
                                src={order.scouting_image}
                                alt="Product from the farmer's scan"
                                className="w-full aspect-video object-cover"
                            />
                        </div>
                    ) : (
                        <div className="py-6 px-4 text-center bg-black/40 rounded-2xl border border-white/5">
                            <p className="text-amber-400 font-semibold text-xs">ప్రత్యక్ష చిత్రం అందుబాటులో లేదు</p>
                            <p className="text-neutral-500 text-[10px] mt-1">
                                No product photo is on file for this order yet.
                            </p>
                        </div>
                    )}
                    <p className="text-center text-neutral-400 text-[10px] font-black uppercase tracking-widest">
                        స్కాన్ నుంచి ఫోటో · Photo from the farmer&apos;s scan
                    </p>
                </div>
            </div>

            {/* Honest AI-assessment notice (replaces the pre-R346
                fabricated chemical-free certificate, R345 B3) */}
            <div className="mt-6 p-6 rounded-3xl relative overflow-hidden flex flex-col items-center justify-center text-center">
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/10 to-transparent" />
                <ShieldCheck size={32} className="text-emerald-400 mb-3" />
                <h4 className="text-white font-black tracking-widest uppercase text-sm mb-2">
                    AI మూల్యాంకనం · AI Assessment
                </h4>
                <p className="text-emerald-100/70 text-xs leading-relaxed max-w-sm flex items-start gap-2 justify-center">
                    <Leaf size={14} className="shrink-0 mt-0.5" />
                    <span>
                        This order&apos;s produce was reviewed by the Jayeone AI arbiter using the
                        farmer&apos;s submitted photos. It is an AI assessment — not a laboratory
                        test or an organic certification.
                    </span>
                </p>
            </div>
        </div>
    );
}

/**
 * The real four-stage logistics timeline, extracted unchanged in behavior so
 * "genuine order status remains correct" is rendered-output-testable.
 */
const STAGES = [
    { key: "PENDING_HARVEST", label: "Pending Harvest", desc: "Your order is confirmed! We'll harvest your vegetables fresh from the field.", icon: Clock, emoji: "🌱" },
    { key: "HARVESTED", label: "Freshly Harvested", desc: "Your vegetables have been hand-picked and are being packed with care.", icon: Package, emoji: "🥬" },
    { key: "OUT_FOR_DELIVERY", label: "On the Way", desc: "Your delivery is en route! Keep your phone handy.", icon: Truck, emoji: "🚚" },
    { key: "COMPLETED", label: "Delivered", desc: "Enjoy your fresh, natural vegetables from local participating farmers!", icon: CheckCircle, emoji: "✅" },
];

export function OrderTimeline({ status }: { status: string }) {
    const currentIndex = STAGES.findIndex(s => s.key === status);

    return (
        <div className="relative">
            {STAGES.map((stage, index) => {
                const isCompleted = index <= currentIndex;
                const isCurrent = index === currentIndex;
                const StageIcon = stage.icon;

                return (
                    <div key={stage.key} className="flex gap-4 mb-0">
                        <div className="flex flex-col items-center">
                            <div className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all duration-500 ${isCurrent
                                ? 'bg-emerald-500/20 border-emerald-500 scale-110'
                                : isCompleted
                                    ? 'bg-emerald-500/10 border-emerald-500/50'
                                    : 'bg-white/[0.03] border-white/10'
                                }`}>
                                {isCurrent ? (
                                    <span className="text-lg">{stage.emoji}</span>
                                ) : isCompleted ? (
                                    <CheckCircle size={16} className="text-emerald-400" />
                                ) : (
                                    <StageIcon size={16} className="text-neutral-600" />
                                )}
                            </div>
                            {index < STAGES.length - 1 && (
                                <div className={`w-0.5 h-16 transition-colors ${isCompleted && index < currentIndex ? 'bg-emerald-500/50' : 'bg-white/[0.05]'}`} />
                            )}
                        </div>

                        <div className={`pt-1.5 pb-6 ${isCurrent ? '' : 'opacity-50'}`}>
                            <h3 className={`font-bold text-sm ${isCurrent ? 'text-white' : isCompleted ? 'text-emerald-400' : 'text-neutral-500'}`}>
                                {stage.label}
                            </h3>
                            <p className="text-neutral-500 text-xs mt-1 leading-relaxed max-w-xs">
                                {stage.desc}
                            </p>
                            {isCurrent && (
                                <div className="mt-2 flex items-center gap-1.5">
                                    <span className="relative flex h-2 w-2">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                                    </span>
                                    <span className="text-emerald-400 text-[10px] font-bold tracking-wider uppercase">Current Status</span>
                                </div>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
