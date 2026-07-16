import Link from "next/link";
import { Leaf, ShoppingBag, BookOpen, Users, ShieldCheck, Package } from "lucide-react";
import { LiveFarmMap } from "@/components/shared/live-farm-map";
import { getSupabaseServerAdmin } from "@/lib/supabase";

export const revalidate = 3600; // refresh stats every hour

async function getLiveStats() {
  try {
    const supabase = getSupabaseServerAdmin();
    const [{ count: farmerCount }, { count: scanCount }, { count: orderCount }] = await Promise.all([
      supabase.from('farmers').select('*', { count: 'exact', head: true }),
      supabase.from('arbiter_decisions').select('*', { count: 'exact', head: true }),
      supabase.from('orders').select('*', { count: 'exact', head: true }),
    ]);
    return {
      farmers: farmerCount ?? 0,
      scans: scanCount ?? 0,
      orders: orderCount ?? 0,
    };
  } catch {
    return { farmers: 0, scans: 0, orders: 0 };
  }
}

export default async function Home() {
  const stats = await getLiveStats();

  return (
    <div className="min-h-screen bg-neutral-950 font-sans text-white selection:bg-emerald-500 selection:text-white flex flex-col items-center justify-center p-6 relative overflow-hidden">
      {/* Subtle ambient background */}
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-emerald-500/10 blur-[150px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-amber-500/5 blur-[120px] rounded-full pointer-events-none" />

      <main className="z-10 max-w-5xl w-full flex flex-col items-center text-center gap-8 mt-8 mb-16">
        {/* Logo */}
        <div className="flex items-center gap-2 mb-4">
          <Leaf size={28} className="text-emerald-500" />
          <span className="text-2xl font-bold tracking-tight">
            Jayeone <span className="text-emerald-500">Farms</span>
          </span>
        </div>

        <div className="inline-block px-4 py-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 text-sm font-medium text-emerald-400">
          🌿  · AI-scanned Quality
        </div>

        <h1 className="text-5xl md:text-7xl font-bold tracking-tight !leading-tight">
          Fresh from the Farm.{" "}
          <br />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-teal-500">
            Direct to You.
          </span>
        </h1>

        <p className="max-w-2xl text-lg md:text-xl text-neutral-400 font-light">
          Buy natural vegetables directly from the farmer. No middlemen. Video-verified growth. Delivered fresh to your door.
        </p>

        <div className="flex flex-col sm:flex-row gap-4 mt-6">
          <Link
            href="/store"
            className="px-8 py-4 rounded-full bg-emerald-500 text-black font-bold text-lg hover:bg-emerald-400 hover:scale-105 transition-all duration-300 flex items-center gap-2"
          >
            <ShoppingBag size={20} />
            Shop Now
          </Link>
          <Link
            href="/journal"
            className="px-8 py-4 rounded-full bg-white/[0.05] border border-white/10 text-neutral-300 font-semibold text-lg hover:bg-white/[0.1] transition-all duration-300 flex items-center gap-2"
          >
            <BookOpen size={20} />
            Farm Journal
          </Link>
        </div>

        {/* 📊 Live Stats Bar — only renders when DB has real data */}
        {(stats.farmers > 0 || stats.scans > 0 || stats.orders > 0) && (
          <div className="flex flex-wrap justify-center gap-6 mt-4 py-5 px-8 rounded-2xl bg-white/[0.04] border border-white/[0.08] w-full max-w-xl">
            <div className="flex items-center gap-2">
              <Users size={16} className="text-emerald-500" />
              <span className="text-sm font-bold text-white">{stats.farmers}</span>
              <span className="text-xs text-neutral-500">Verified Farmers</span>
            </div>
            <div className="w-px h-6 bg-white/10 hidden sm:block" />
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-500" />
              <span className="text-sm font-bold text-white">{stats.scans.toLocaleString()}</span>
              <span className="text-xs text-neutral-500">AI Scans</span>
            </div>
            <div className="w-px h-6 bg-white/10 hidden sm:block" />
            <div className="flex items-center gap-2">
              <Package size={16} className="text-emerald-500" />
              <span className="text-sm font-bold text-white">{stats.orders.toLocaleString()}</span>
              <span className="text-xs text-neutral-500">Orders Fulfilled</span>
            </div>
          </div>
        )}

        {/* Trust indicators */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full mt-10 text-left">
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex flex-col items-start hover:bg-white/[0.05] transition-colors">
            <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-xl mb-4">🥬</div>
            <h3 className="text-lg font-semibold text-white mb-2">Harvested Fresh</h3>
            <p className="text-neutral-500 text-sm">Every vegetable is picked fresh from the field. You order, we harvest. Maximum nutrients guaranteed.</p>
          </div>
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex flex-col items-start hover:bg-white/[0.05] transition-colors">
            <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-xl mb-4">📱</div>
            <h3 className="text-lg font-semibold text-white mb-2">Video-Verified</h3>
            <p className="text-neutral-500 text-sm">Watch the actual growth timeline of your vegetables. Every crop documented from seed to harvest.</p>
          </div>
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex flex-col items-start hover:bg-white/[0.05] transition-colors">
            <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-xl mb-4">🧬</div>
            <h3 className="text-lg font-semibold text-white mb-2">AI Quality Check</h3>
            <p className="text-neutral-500 text-sm">Every product is analyzed by Jayeone AI to verify zero synthetic chemical use.</p>
          </div>
        </div>

        {/* Global Live Trust Map */}
        <div className="w-full mt-24 mb-12">
          <div className="text-left mb-8">
            <h2 className="text-3xl font-bold tracking-tight mb-2">The Transparency Network</h2>
            <p className="text-neutral-400">Watch the exact farms healing soil in real-time. Every pin represents a verified natural harvest.</p>
          </div>
          <LiveFarmMap />
        </div>
      </main>
    </div>
  );
}
