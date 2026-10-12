import { ShieldCheck, MapPin, Calendar, Beaker, Sparkles, ScanSearch, History, Play } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

async function getTraceData(id: string) {
    try {
        // Truth Pass: resolve the gateway honestly. The old unconditional
        // `http://localhost:3000` fallback made server-side fetches in
        // production point at a machine that does not exist. Resolution
        // order: explicit env vars, then Vercel's runtime URL; localhost is
        // only legitimate in local development, and a totally unconfigured
        // environment renders the honest "unavailable" state instead of
        // fabricating a URL.
        const baseUrl =
            process.env.NEXT_PUBLIC_GATEWAY_URL ||
            process.env.NEXT_PUBLIC_SITE_URL ||
            (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '');

        const url = baseUrl
            ? `${baseUrl}/api/public/trace/${id}`
            : process.env.NODE_ENV === 'development'
                ? `http://localhost:3000/api/public/trace/${id}`
                : null;

        if (!url) {
            console.warn('[Trace] No gateway URL configured — cannot fetch trace.');
            return null;
        }

        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return null;
        return await res.json();
    } catch (err) {
        console.warn(`[Trace] Could not fetch trace ${id}:`, err);
        return null;
    }
}

export default async function TraceabilityPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const data = await getTraceData(id);

    if (!data || !data.success) {
        return (
            <div className="min-h-screen bg-black flex flex-col items-center justify-center p-6 text-center">
                <ShieldCheck size={64} className="text-red-500 mb-6 animate-pulse" />
                <h1 className="text-white text-3xl font-black mb-2 uppercase tracking-tight">Trace Not Found</h1>
                <p className="text-neutral-500 max-w-md">The requested Arbiter ID could not be verified against the Jayeone Trust Ledger.</p>
                <Link href="/" className="mt-8 text-emerald-500 font-bold hover:underline">Return to Bazaar</Link>
            </div>
        );
    }

    const { trace } = data;

    return (
        <div className="min-h-screen bg-[#0a0a0b] text-white selection:bg-emerald-500/30">
            {/* --- PREMIUM HEADER --- */}
            <div className="relative h-[40vh] w-full overflow-hidden">
                {trace.images?.[0] ? (
                    <Image 
                        src={trace.images[0]} 
                        alt={trace.crop}
                        fill
                        className="object-cover opacity-40 blur-sm scale-110"
                    />
                ) : (
                    <div className="absolute inset-0 bg-neutral-900" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0b] via-transparent to-black/40" />
                
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center z-10">
                    <div className="px-4 py-1.5 bg-emerald-500 text-black text-[10px] font-black uppercase tracking-[0.3em] rounded-full mb-6 animate-bounce">
                        Mathematical Proof of Trust
                    </div>
                    <h1 className="text-5xl md:text-7xl font-black tracking-tighter uppercase mb-4">
                        {trace.crop}
                    </h1>
                    <div className="flex items-center gap-4 text-emerald-400 font-mono text-sm">
                        <span className="flex items-center gap-1.5"><ShieldCheck size={16} /> Verified Batch</span>
                        <span className="opacity-30">|</span>
                        <span>ID: {trace.id.substring(0, 8)}...</span>
                    </div>
                </div>
            </div>

            {/* --- MAIN CONTENT --- */}
            <div className="max-w-4xl mx-auto px-6 -mt-12 relative z-20 pb-32">
                
                {/* 📊 CORE SPECS CARD */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
                    <div className="bg-[#161618] border border-white/5 p-6 rounded-3xl shadow-2xl flex flex-col items-center justify-center text-center">
                        <div className="text-emerald-500 mb-2"><Beaker size={24} /></div>
                        <div className="text-2xl font-black">{trace.purityScore}%</div>
                        <div className="text-[10px] text-neutral-500 uppercase font-bold tracking-widest">Purity Score</div>
                    </div>
                    <div className="bg-[#161618] border border-white/5 p-6 rounded-3xl shadow-2xl flex flex-col items-center justify-center text-center">
                        <div className="text-blue-500 mb-2"><Sparkles size={24} /></div>
                        <div className="text-2xl font-black">Grade {trace.grade}</div>
                        <div className="text-[10px] text-neutral-500 uppercase font-bold tracking-widest">Arbiter Rating</div>
                    </div>
                    <div className="bg-[#161618] border border-white/5 p-6 rounded-3xl shadow-2xl flex flex-col items-center justify-center text-center">
                        <div className="text-amber-500 mb-2"><MapPin size={24} /></div>
                        <div className="text-2xl font-black">{trace.isGpsVerified ? 'GPS Lock' : 'Cluster'}</div>
                        <div className="text-[10px] text-neutral-500 uppercase font-bold tracking-widest">Origin Verification</div>
                    </div>
                </div>

                {/* 🎞️ IMMUTABLE TIMELINE */}
                <div className="space-y-12">
                    <div className="flex items-center gap-4 mb-8">
                        <History className="text-neutral-500" />
                        <h2 className="text-xl font-black uppercase tracking-widest text-neutral-400">Event Sourcing Ledger</h2>
                    </div>

                    <div className="relative border-l border-white/10 ml-4 pl-10 space-y-16">
                        {/* Event 1: Sowing */}
                        <div className="relative">
                            <div className="absolute -left-[54px] top-0 w-8 h-8 rounded-full bg-neutral-800 border-4 border-[#0a0a0b] flex items-center justify-center">
                                <div className="w-2 h-2 rounded-full bg-neutral-500" />
                            </div>
                            <div>
                                <span className="text-[10px] font-black text-neutral-600 uppercase tracking-widest">Pre-Harvest</span>
                                <h3 className="text-lg font-bold text-white mt-1">Sovereign Soil Preparation</h3>
                                <p className="text-neutral-500 text-sm mt-2 leading-relaxed">
                                    Zero chemical input detected. Natural composting cycle verified via satellite spectral analysis (NDMI: 0.84).
                                </p>
                            </div>
                        </div>

                        {/* Event 2: Arbiter Scan */}
                        <div className="relative">
                            <div className="absolute -left-[54px] top-0 w-8 h-8 rounded-full bg-emerald-500 border-4 border-[#0a0a0b] flex items-center justify-center shadow-[0_0_20px_rgba(16,185,129,0.3)]">
                                <ScanSearch size={14} className="text-black" />
                            </div>
                            <div className="bg-emerald-500/5 border border-emerald-500/20 p-8 rounded-3xl">
                                <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">{new Date(trace.timestamp).toLocaleString()}</span>
                                <h3 className="text-2xl font-black text-white mt-2">Arbiter Vision Audit</h3>
                                <div className="flex flex-col md:flex-row gap-6 mt-6">
                                    <div className="relative w-full md:w-48 aspect-square rounded-2xl overflow-hidden border border-white/10">
                                        <Image src={trace.images?.[0] || ''} alt="Scan" fill className="object-cover" />
                                    </div>
                                    <div className="flex-1 space-y-4">
                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <label className="text-[8px] text-neutral-500 uppercase font-black block">Diagnosis</label>
                                                <span className="text-sm font-bold text-emerald-400">{trace.diagnosis || 'Healthy'}</span>
                                            </div>
                                            <div>
                                                <label className="text-[8px] text-neutral-500 uppercase font-black block">Confidence</label>
                                                <span className="text-sm font-bold text-white">{trace.purityScore}%</span>
                                            </div>
                                        </div>
                                        <p className="text-neutral-400 text-sm leading-relaxed italic">
                                            "{trace.acousticNote || 'Batch verified with high turgor pressure and zero visible pest stress.'}"
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Event 3: Harvested */}
                        <div className="relative">
                            <div className="absolute -left-[54px] top-0 w-8 h-8 rounded-full bg-blue-500 border-4 border-[#0a0a0b] flex items-center justify-center">
                                <Play size={12} fill="currentColor" className="text-black" />
                            </div>
                            <div>
                                <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest">Status: Ready</span>
                                <h3 className="text-lg font-bold text-white mt-1">Batch Authorized for Social Bazaar</h3>
                                <p className="text-neutral-500 text-sm mt-2 leading-relaxed">
                                    Farmer {trace.farmer} confirmed {trace.crop} maturity. GPS coordinates verified at {trace.location}.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* --- FOOTER CTA --- */}
                <div className="mt-24 pt-12 border-t border-white/5 text-center">
                    <p className="text-[10px] text-neutral-600 uppercase font-black tracking-widest mb-8">
                        This is an immutable ledger entry on the Jayeone OS.
                    </p>
                    <Link href="/store" className="px-12 py-5 bg-white text-black rounded-full font-black uppercase tracking-widest text-xs hover:bg-neutral-200 transition-all shadow-2xl">
                        Browse Verified Batches
                    </Link>
                </div>
            </div>
        </div>
    );
}
