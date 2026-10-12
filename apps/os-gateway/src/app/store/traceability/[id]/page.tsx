import Link from "next/link";
import { ArrowLeft, ShieldCheck, Leaf, Activity, CheckCircle2, CalendarClock } from "lucide-react";
import { getSupabaseServerAdmin } from "@/lib/supabase";

/**
 * /store/traceability/[id] — Truth Pass rewrite (issue #103 unified P0).
 *
 * The previous implementation was a fully hardcoded theater sheet: "Natural
 * Tomatoes", "Molecular Score 92/100", "4.2x Vitality Multiplier", "Farmer
 * Ravi's Plot", "TX-99281 Supabase anchor", "Clean Arrival Guaranteed" —
 * none of it read the database, and it contradicted the PDP of the very
 * same product ID.
 *
 * This version reads the REAL product row and renders only what we
 * actually know: who grew it, when it was listed, the AI scan status and
 * date, and the farmer's verification frames when they exist. No scores,
 * no multipliers, no guarantees, no fake ledger anchors.
 */
export default async function TraceabilityPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;

    const supabase = getSupabaseServerAdmin();
    const { data: product } = await supabase
        .from("products")
        .select(`
            id, name, category, unit, price_per_unit, created_at,
            last_scan_at, arbiter_status, market_grade, verification_images,
            is_active, farmers(name, area)
        `)
        .eq("id", id)
        .single();

    if (!product) {
        return (
            <div className="min-h-screen bg-neutral-950 flex items-center justify-center text-neutral-400">
                <div className="text-center">
                    <p className="text-6xl mb-4">🔍</p>
                    <h1 className="text-2xl font-bold text-white mb-2">No traceability data for this ID</h1>
                    <p className="mb-6 text-sm">This product does not exist or is no longer listed.</p>
                    <Link href="/store" className="px-6 py-3 rounded-full bg-emerald-500 text-black font-bold hover:bg-emerald-400 transition-all">
                        Back to Store
                    </Link>
                </div>
            </div>
        );
    }

    const farmerName = (product.farmers as any)?.name;
    const farmerArea = (product.farmers as any)?.area;
    const verified = product.arbiter_status === "VERIFIED" || product.arbiter_status === "SAFE";
    const verificationImages: string[] = Array.isArray(product.verification_images)
        ? product.verification_images.slice(0, 4)
        : [];

    const fmtDate = (d: string | null) =>
        d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null;

    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-white selection:bg-emerald-500 selection:text-white p-6 pb-24 relative overflow-hidden">
            <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-500/10 blur-[150px] rounded-full pointer-events-none" />

            <main className="max-w-3xl mx-auto flex flex-col gap-6 relative z-10">
                <header className="flex items-center gap-4 py-4">
                    <Link href={`/store/${id}`} className="p-2 bg-white/5 hover:bg-white/10 rounded-full transition-colors">
                        <ArrowLeft size={20} />
                    </Link>
                    <div>
                        <h1 className="text-xl font-bold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400">
                            Traceability
                        </h1>
                        <p className="text-sm text-neutral-400">What we verifiably know about this crop</p>
                    </div>
                </header>

                {/* Product summary — real row, real farmer */}
                <section className="bg-white/[0.03] border border-white/10 rounded-3xl p-6 sm:p-8">
                    <div className="flex flex-col gap-4">
                        <div>
                            <span className="text-xs text-emerald-400 font-bold tracking-widest uppercase">{product.category || "Produce"}</span>
                            <h2 className="text-3xl font-black mt-1">{product.name}</h2>
                            <p className="text-neutral-400 font-medium text-sm mt-1">
                                {farmerName ? `Grown by ${farmerName}${farmerArea ? ` · ${farmerArea}` : ""}` : "Farmer name pending verification"}
                            </p>
                        </div>

                        <div className="grid grid-cols-2 gap-4 mt-2">
                            <div className="bg-black/40 border border-white/5 p-4 rounded-2xl flex flex-col gap-1">
                                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest flex items-center gap-1"><CalendarClock size={12} /> Listed On</span>
                                <span className="text-lg font-bold text-white">{fmtDate(product.created_at) ?? "—"}</span>
                            </div>
                            <div className="bg-black/40 border border-white/5 p-4 rounded-2xl flex flex-col gap-1">
                                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest flex items-center gap-1"><Activity size={12} /> Last AI Scan</span>
                                <span className="text-lg font-bold text-white">{fmtDate(product.last_scan_at) ?? "Not scanned yet"}</span>
                            </div>
                        </div>
                    </div>
                </section>

                {/* AI scan status — the honest version of the old "Molecular Score" */}
                <section className="flex gap-4">
                    <div className="w-12 flex flex-col items-center">
                        <div className={`w-12 h-12 rounded-full flex items-center justify-center z-10 border ${verified ? "bg-emerald-500/20 border-emerald-500/30 text-emerald-400" : "bg-blue-500/20 border-blue-500/30 text-blue-400"}`}>
                            <ShieldCheck size={20} />
                        </div>
                        <div className="w-0.5 h-full bg-gradient-to-b from-emerald-500/20 to-transparent -my-2" />
                    </div>
                    <div className="flex-1 bg-white/[0.02] border border-white/5 p-6 rounded-3xl mb-4">
                        <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-widest mb-2">AI Scan Status</h3>
                        {verified ? (
                            <p className="text-neutral-300 text-sm leading-relaxed">
                                Our arbiter AI reviewed this farmer&apos;s submitted photos and field logs and
                                assessed them as low-risk ({product.arbiter_status}
                                {product.market_grade ? `, grade ${product.market_grade}` : ""}) on{" "}
                                {fmtDate(product.last_scan_at) ?? "a recent scan"}. This is an AI assessment —
                                not a laboratory test.
                            </p>
                        ) : (
                            <p className="text-neutral-300 text-sm leading-relaxed">
                                This crop has {product.last_scan_at ? "not yet cleared" : "not yet run"} our AI
                                review ({product.arbiter_status ?? "no status yet"}). It is listed while under
                                review — buy with that in mind.
                            </p>
                        )}
                    </div>
                </section>

                {/* Farmer verification frames — only when they actually exist */}
                {verificationImages.length > 0 && (
                    <section className="flex gap-4">
                        <div className="w-12 flex flex-col items-center">
                            <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-500/30 flex items-center justify-center z-10 text-amber-400">
                                <Leaf size={20} />
                            </div>
                            <div className="w-0.5 h-full bg-gradient-to-b from-amber-500/20 to-transparent -my-2" />
                        </div>
                        <div className="flex-1 bg-white/[0.02] border border-white/5 p-6 rounded-3xl mb-4">
                            <h3 className="text-sm font-bold text-amber-400 uppercase tracking-widest mb-3">Farmer Verification Frames</h3>
                            <div className="grid grid-cols-4 gap-3">
                                {verificationImages.map((img, i) => (
                                    <div key={i} className="aspect-[3/4] bg-neutral-900 rounded-xl overflow-hidden border border-white/5">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={img} alt={`Verification frame ${i + 1}`} className="w-full h-full object-cover" />
                                    </div>
                                ))}
                            </div>
                            <p className="text-neutral-500 text-[10px] mt-3">Captured by the farmer during live verification.</p>
                        </div>
                    </section>
                )}

                {/* Honest footer */}
                <section className="flex gap-4">
                    <div className="w-12 flex flex-col items-center">
                        <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center z-10 text-emerald-400">
                            <CheckCircle2 size={20} />
                        </div>
                    </div>
                    <div className="flex-1 bg-white/[0.02] border border-white/5 p-6 rounded-3xl">
                        <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-widest mb-2">Delivery</h3>
                        <p className="text-neutral-300 text-sm">
                            Harvested after you order and delivered to your door with payment on harvest
                            (UPI or cash). If the produce does not look right at the door, you can refuse it.
                        </p>
                    </div>
                </section>

                {/* AI disclaimer — same honest contract as the PDP */}
                <div className="bg-white/[0.02] border border-white/[0.05] rounded-3xl p-6 text-xs text-neutral-500">
                    <h3 className="font-bold text-neutral-400 mb-2">AI Disclaimer</h3>
                    <ol className="list-decimal list-inside space-y-1">
                        <li>The AI assesses based on provided media.</li>
                        <li>Real-world conditions may vary.</li>
                        <li>This is not a guarantee of absolute purity.</li>
                        <li>Consumers should exercise their own judgment.</li>
                        <li>JayeoneOS is a technology platform, not a certifier.</li>
                    </ol>
                </div>

                <Link
                    href={`/store/${id}`}
                    className="text-center px-6 py-3 rounded-full bg-emerald-500 text-black font-bold text-sm hover:bg-emerald-400 transition-all w-fit mx-auto"
                >
                    View Product Page
                </Link>
            </main>
        </div>
    );
}
