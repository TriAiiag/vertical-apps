import { cookies } from "next/headers";
import { getSupabaseServerClient, verifyAdminSession } from "@/lib/security/route-guards";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { isOrderId, RECEIPT_PROOF_COOKIE, verifyOrderProof } from "@/lib/security/order-proof";
import { 
    CheckCircle2, 
    ArrowLeft, 
    ShieldCheck, 
    MapPin, 
    Calendar, 
    Clock, 
    ArrowRight,
    QrCode,
    Download,
    Package
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";

import { DownloadButton } from "./download-button";
import { formatMeasureQuantityBilingual } from "@jayeone/shared-logic";

export const dynamic = 'force-dynamic';

function maskName(name?: string): string {
    if (!name?.trim()) return 'Valued Customer';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) {
        return parts[0][0] + '***';
    }
    return `${parts[0][0]}*** ${parts[parts.length - 1][0]}.`;
}

function Recovery() {
    return (
        <main className="mx-auto max-w-xl px-6 py-12 space-y-4">
            <h1>రసీదు అందుబాటులో లేదు. / Receipt unavailable.</h1>
            <p>మీకు వచ్చిన ఆర్డర్ నిర్ధారణ లింక్‌ను తెరవండి. / Open the link in your order confirmation.</p>
            <p>గెస్ట్ OTP పునరుద్ధరణ ఇంకా అందుబాటులో లేదు. / Guest OTP recovery is unavailable.</p>
            <Link href="/login?redirectTo=/account">OTPతో ఖాతాలోకి ప్రవేశించండి / Sign in with OTP</Link>
            <p><a href="mailto:hello@triaiiag.com">సహాయం / Contact support</a></p>
        </main>
    );
}

const RECEIPT_LINES = `order_items (
    product_name, quantity, price_locked,
    products (name, verification_images, unit, location_verified, last_decision_id, last_scan_at, market_grade)
)`;

export default async function ReceiptPage({ params }: {
    params: Promise<{ id: string }>;
    searchParams?: Promise<{ token?: string | string[] }>;
}) {
    const { id } = await params;
    if (!isOrderId(id)) return <Recovery />;
    const cookieStore = await cookies();
    const proof = verifyOrderProof(cookieStore.get(RECEIPT_PROOF_COOKIE)?.value, 'receipt:');
    const staff = proof?.orderId !== id && await verifyAdminSession(cookieStore.get('jayeone_admin_session')?.value);
    const privileged = proof?.orderId === id || staff;

    const order = await (async () => {
        if (privileged) {
            const { data, error } = await getSupabaseServerAdmin().from('orders')
                .select(`id, total_amount, customers(full_name), ${RECEIPT_LINES}`)
                .eq('id', id).maybeSingle();
            return error ? null : data;
        }

        const client = await getSupabaseServerClient();
        const { data: { user } } = await client.auth.getUser();
        if (!user) return null;
        const { data, error } = await client.from('orders')
            .select(`id, total_amount, customers!inner(full_name), ${RECEIPT_LINES}`)
            .eq('id', id).eq('customers.user_id', user.id).maybeSingle();
        return error ? null : data;
    })().catch(() => null);
    if (!order) return <Recovery />;

    return (
        <div className="min-h-screen bg-neutral-950 text-white pb-20">
            {/* Header */}
            <div className="sticky top-0 bg-neutral-950/60 backdrop-blur-xl border-b border-white/10 p-6 z-50">
                <div className="max-w-2xl mx-auto flex justify-between items-center">
                    <Link href="/store" className="p-2 hover:bg-white/5 rounded-full transition-colors">
                        <ArrowLeft size={20} />
                    </Link>
                    <h1 className="text-sm font-black uppercase tracking-[0.3em]">రసీదు / Trust Receipt</h1>
                    <DownloadButton />
                </div>
            </div>

            <main className="max-w-2xl mx-auto p-6 space-y-10">
                {/* Status Hero */}
                <div className="text-center space-y-4">
                    <div className="inline-flex items-center justify-center w-20 h-20 rounded-[32px] bg-emerald-500/10 border-2 border-emerald-500/20 text-emerald-500 mb-2">
                        <CheckCircle2 size={40} />
                    </div>
                    <h2 className="text-3xl font-black italic tracking-tighter uppercase">ఆర్డర్ నిర్ధారించబడింది / Order Confirmed</h2>
                    <p className="text-neutral-500 text-sm font-medium">ధన్యవాదాలు, {maskName(order.customers?.full_name)}. మీ నమ్మకం ప్రకృతి వ్యవసాయాన్ని ప్రోత్సహిస్తుంది. (Thank you. Your trust supports natural farming.)</p>
                </div>

                {/* QR Code & ID Section */}
                <div className="bg-white/[0.03] border border-white/10 rounded-[40px] p-8 flex flex-col items-center gap-6 relative overflow-hidden shadow-2xl">
                    <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-emerald-500 via-amber-500 to-emerald-500" />
                    <div className="p-6 bg-white rounded-3xl">
                        <QrCode size={160} className="text-black" />
                    </div>
                    <div className="text-center">
                        <span className="text-[10px] text-neutral-500 font-black uppercase tracking-widest block mb-1">Order Fingerprint</span>
                        <code className="text-xs font-mono text-emerald-400">{order.id}</code>
                    </div>
                </div>

                {/* Trust Items: The "Seed-to-Table" Proof */}
                <div className="space-y-6">
                    <h3 className="text-xs font-black uppercase tracking-[0.2em] text-neutral-500 flex items-center gap-2">
                        <ShieldCheck size={16} className="text-emerald-500" />
                        Verifiable Evidence
                    </h3>

                    {order.order_items.map((item: any, idx: number) => (
                        <div key={idx} className="bg-white/[0.03] border border-white/[0.05] rounded-[32px] overflow-hidden">
                            <div className="p-6 flex justify-between items-start border-b border-white/5">
                                <div>
                                    <h4 className="text-lg font-bold text-white">{item.products?.name || item.product_name}</h4>
                                    <p className="text-neutral-500 text-xs font-medium uppercase tracking-widest mt-1">
                                        {/* Phase 0a: price_locked is integer paise.
                                            r195 NN-24: bilingual measure words on the
                                            money document — పావు కిలో (0.25 kg) */}
                                        పరిమాణం / Quantity: {formatMeasureQuantityBilingual(item.quantity, item.products?.unit || 'kg')} · ₹{(item.price_locked / 100).toFixed(2)}
                                    </p>
                                </div>
                                <div className="px-2 py-1 bg-emerald-500/10 rounded-lg text-[8px] font-black text-emerald-400 uppercase tracking-widest border border-emerald-500/20">
                                    Grade {item.products?.market_grade || '—'}
                                </div>
                            </div>

                            {/* Trust Story Mini-Carousel */}
                            <div className="p-6 space-y-4">
                                <span className="text-[9px] text-neutral-500 font-black uppercase tracking-widest block">Verification Mandate (4-Frame Proof)</span>
                                <div className="grid grid-cols-4 gap-2">
                                    {item.products?.verification_images?.slice(0, 4).map((img: string, i: number) => (
                                        <div key={i} className="aspect-[3/4] bg-neutral-900 rounded-xl overflow-hidden border border-white/5">
                                            <img src={img} alt="Evidence" className="w-full h-full object-cover" />
                                        </div>
                                    ))}
                                    {(!item.products?.verification_images || item.products?.verification_images.length === 0) && (
                                        <div className="col-span-4 py-8 bg-black/20 rounded-2xl border border-white/5 flex flex-col items-center justify-center text-center">
                                            <Package size={24} className="text-neutral-700 mb-2" />
                                            <span className="text-[10px] text-neutral-600 font-bold uppercase tracking-widest">No verification images recorded</span>
                                        </div>
                                    )}
                                </div>

                                <div className="flex justify-between items-center pt-2">
                                    <div className="flex items-center gap-2">
                                        <MapPin size={12} className="text-emerald-500" />
                                        {/* H-1 (r225f): boolean trust signal, parity with the
                                            public API's locationVerified: !!last_decision_id.
                                            No raw coordinates on a printable, token-linkable
                                            document (DPDP) — and no fabricated fallback
                                            coordinates either. */}
                                        <span className="text-[10px] text-neutral-400 font-mono">
                                            {item.products?.location_verified && item.products?.last_decision_id ? "Location verified ✓ — scan on file" : "Location not yet verified"}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Clock size={12} className="text-neutral-500" />
                                        <span className="text-[10px] text-neutral-500 font-mono">
                                            {item.products?.last_scan_at ? new Date(item.products?.last_scan_at).toLocaleTimeString() : "Not scanned yet"}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Summary Table — Phase 0a: total_amount is integer paise.
                    The historical "Eco-Packaging Mandate" line item was a
                    fabrication on a financial document: the checkout RPC never
                    charged any packaging fee, so the receipt subtracted ₹50
                    that does not exist in the escrow ledger. Removed per the
                    honest-UX mandate; a real fee must be charged server-side
                    before it may appear on a receipt. */}
                <div className="bg-white/[0.03] border border-white/10 rounded-[32px] p-8 space-y-4">
                    <div className="pt-4 border-t border-white/10 flex justify-between items-end">
                        <span className="text-xs font-black uppercase tracking-widest">మొత్తం చెల్లింపు / Total Secured</span>
                        <span className="text-3xl font-black italic tracking-tighter text-emerald-400">₹{(order.total_amount / 100).toFixed(2)}</span>
                    </div>
                </div>

                {/* Footer Message */}
                <div className="text-center p-10 border-t border-white/5">
                    <p className="text-[10px] text-neutral-600 font-black uppercase tracking-[0.3em] leading-relaxed">
                        Jayeone OS: Closing the gap between field and table. 
                        Scan the QR code on your box to re-verify the seal.
                    </p>
                </div>
            </main>
        </div>
    );
}
