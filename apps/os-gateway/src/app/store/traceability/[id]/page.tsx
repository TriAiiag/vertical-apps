import Link from "next/link";
import { ArrowLeft, ShieldCheck, Beaker, Leaf, LocateFixed, Activity, Database, CheckCircle2 } from "lucide-react";
import Image from "next/image";

export default async function TraceabilityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // In a real app, we fetch product + disease_detections + farmer using params.id
  // This is a UI implementation for Phase 8 showing what the consumer sees.

  return (
    <div className="min-h-screen bg-neutral-950 font-sans text-white selection:bg-emerald-500 selection:text-white p-6 pb-24 relative overflow-hidden">
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-500/10 blur-[150px] rounded-full pointer-events-none" />
      
      <main className="max-w-3xl mx-auto flex flex-col gap-6 relative z-10">
        <header className="flex items-center gap-4 py-4">
          <Link href="/store" className="p-2 bg-white/5 hover:bg-white/10 rounded-full transition-colors">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400">
              Jayeone Traceability Ledger
            </h1>
            <p className="text-sm text-neutral-400">Verifiable Block-level Harvest Data</p>
          </div>
        </header>

        <section className="bg-white/[0.03] border border-white/10 rounded-3xl p-6 sm:p-8 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/5 blur-[100px] rounded-full -mr-32 -mt-32 pointer-events-none" />
          
          <div className="flex flex-col sm:flex-row gap-6 items-start">
            <div className="w-full sm:w-1/3 aspect-square rounded-2xl bg-neutral-900 overflow-hidden relative border border-white/5">
                <Image
                    src="https://images.unsplash.com/photo-1592150621344-828ec1890205?auto=format&fit=crop&w=400&q=80"
                    alt="Product"
                    fill
                    className="object-cover opacity-80"
                />
                <div className="absolute bottom-2 left-2 bg-black/80 backdrop-blur px-2 py-1 rounded-lg border border-emerald-500/30">
                  <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1">
                    <ShieldCheck size={12}/> Verified Pure
                  </span>
                </div>
            </div>
            
            <div className="flex-1 flex flex-col gap-4">
              <div>
                <h2 className="text-3xl font-black">Natural Tomatoes</h2>
                <p className="text-neutral-400 font-medium">Batch #{id.substring(0,6).toUpperCase()}-99A</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-black/40 border border-white/5 p-4 rounded-2xl flex flex-col gap-1">
                  <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest flex items-center gap-1"><Beaker size={12}/> Molecular Score</span>
                  <span className="text-2xl font-black text-emerald-400">92/100</span>
                  <span className="text-xs text-neutral-500">High Lycopene Index</span>
                </div>
                <div className="bg-black/40 border border-white/5 p-4 rounded-2xl flex flex-col gap-1">
                  <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest flex items-center gap-1"><Activity size={12}/> Vitality Multiplier</span>
                  <span className="text-2xl font-black text-blue-400">4.2x</span>
                  <span className="text-xs text-neutral-500">vs Conv. Farming</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* The Digital Passport Timeline */}
        <section className="mt-8 flex flex-col gap-8 relative">
          
          {/* Farm Origin */}
          <div className="flex gap-4">
            <div className="w-12 flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-blue-500/20 border border-blue-500/30 flex items-center justify-center z-10 text-blue-400">
                <LocateFixed size={20} />
              </div>
              <div className="w-0.5 h-full bg-gradient-to-b from-blue-500/20 to-emerald-500/20 -my-2" />
            </div>
            <div className="flex-1 bg-white/[0.02] border border-white/5 p-6 rounded-3xl mb-4">
              <h3 className="text-sm font-bold text-blue-400 uppercase tracking-widest mb-1">Farm Origin</h3>
              <p className="text-xl font-bold mb-2">Farmer Ravi's Plot</p>
              <div className="grid grid-cols-2 gap-2 mt-4 text-sm">
                <div className="text-neutral-400">GPS Cluster</div>
                <div className="text-right font-mono text-neutral-300">14.6811, 77.6002</div>
                <div className="text-neutral-400">Soil Type</div>
                <div className="text-right font-medium text-white">Red Loamy, High Carbon</div>
                <div className="text-neutral-400">Seed Strategy</div>
                <div className="text-right font-medium text-white">Indigenous Heirloom</div>
              </div>
            </div>
          </div>

          {/* Healing Intervention */}
          <div className="flex gap-4">
            <div className="w-12 flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-500/30 flex items-center justify-center z-10 text-amber-400">
                <Leaf size={20} />
              </div>
              <div className="w-0.5 h-full bg-gradient-to-b from-amber-500/20 to-emerald-500/20 -my-2" />
            </div>
            <div className="flex-1 bg-white/[0.02] border border-white/5 p-6 rounded-3xl mb-4">
              <h3 className="text-sm font-bold text-amber-400 uppercase tracking-widest mb-1">AI-scanned Healing</h3>
              <p className="text-xl font-bold mb-2">Zero Budget Natural Farming</p>
              <p className="text-neutral-400 text-sm mb-4 leading-relaxed">
                On Day 24, Groq Vision detected early heat stress. The farmer successfully cured the crop using a <b>Neem & Cow-Urine bio-extract</b> instead of toxic urea.
              </p>
              <div className="flex items-center gap-2 text-xs font-mono text-neutral-500 bg-black/40 p-3 rounded-xl border border-white/5">
                <Database size={12} className="text-emerald-500" />
                Proof anchored to Supabase Ledger: TX-99281
              </div>
            </div>
          </div>

          {/* Harvest & Dispatch */}
          <div className="flex gap-4">
            <div className="w-12 flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center z-10 text-emerald-400">
                <CheckCircle2 size={20} />
              </div>
            </div>
            <div className="flex-1 bg-white/[0.02] border border-white/5 p-6 rounded-3xl">
              <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-widest mb-1">Harvest & Dispatch</h3>
              <p className="text-xl font-bold mb-2">Clean Arrival Guaranteed</p>
              <p className="text-neutral-400 text-sm">
                Plucked at peak Ripeness (Sugar Brix: 6.8). Transported via Jayeone Hub with strict multi-node verification.
              </p>
            </div>
          </div>

        </section>

      </main>
    </div>
  );
}
