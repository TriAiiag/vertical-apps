"use client";

import React, { useState, useEffect } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Droplet, Gift, Sparkles, Sprout, CheckCircle2 } from "lucide-react";

export function VirtualOrchardWidget() {
  const router = useRouter();
  const [droplets, setDroplets] = useState<number>(45);
  const [treeProgress, setTreeProgress] = useState<number>(68); // % to free harvest box
  const [claimedToday, setClaimedToday] = useState<boolean>(false);
  const [justWatered, setJustWatered] = useState<boolean>(false);

  const checkAuth = async () => {
    const supabase = getSupabaseBrowserClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      toast.error("Please sign in to your Jayeon account first to save & grow your Orchard Tree!");
      router.push("/login?redirectTo=/store");
      return false;
    }
    return true;
  };

  useEffect(() => {
    try {
      const savedDrops = localStorage.getItem("jayeon_water_droplets");
      const savedProgress = localStorage.getItem("jayeon_tree_progress");
      const savedClaimed = localStorage.getItem("jayeon_claimed_date");
      
      if (savedDrops) setDroplets(parseInt(savedDrops, 10));
      if (savedProgress) setTreeProgress(parseInt(savedProgress, 10));
      
      const today = new Date().toISOString().split("T")[0];
      if (savedClaimed === today) setClaimedToday(true);
    } catch (e) {
      console.warn("Could not read gamification localStorage", e);
    }
  }, []);

  const handleClaimDaily = async () => {
    if (claimedToday) return;
    const authed = await checkAuth();
    if (!authed) return;

    const newDrops = droplets + 15;
    setDroplets(newDrops);
    setClaimedToday(true);
    toast.success("💧 Claimed +15 Water Droplets!");
    try {
      const today = new Date().toISOString().split("T")[0];
      localStorage.setItem("jayeon_water_droplets", String(newDrops));
      localStorage.setItem("jayeon_claimed_date", today);
    } catch (e) {}
  };

  const handleWaterTree = async () => {
    if (droplets < 10) return;
    const authed = await checkAuth();
    if (!authed) return;

    const nextDrops = droplets - 10;
    const nextProgress = Math.min(100, treeProgress + 5);
    setDroplets(nextDrops);
    setTreeProgress(nextProgress);
    setJustWatered(true);
    setTimeout(() => setJustWatered(false), 1200);

    try {
      localStorage.setItem("jayeon_water_droplets", String(nextDrops));
      localStorage.setItem("jayeon_tree_progress", String(nextProgress));
    } catch (e) {}
  };

  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-950/40 via-neutral-900/90 to-neutral-900/90 border border-emerald-500/20 p-5 sm:p-6 shadow-xl">
      {/* Glow highlight */}
      <div className="absolute -top-12 -right-12 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
        {/* Left: Title & Tree Progress */}
        <div className="flex items-start sm:items-center gap-4">
          <div className="w-14 h-14 shrink-0 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-2xl relative">
            🌱
            {justWatered && (
              <span className="absolute -top-2 -right-2 bg-emerald-400 text-neutral-950 text-[10px] font-black px-1.5 py-0.5 rounded-full animate-bounce">
                +5%
              </span>
            )}
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-[10px] font-black text-emerald-300 uppercase tracking-wider">
                DuoDuo Orchard Loyalty
              </span>
              <span className="text-neutral-400 text-xs">Grow Your Virtual Tree</span>
            </div>
            <h3 className="text-white font-bold text-base sm:text-lg mt-1 flex items-center gap-2">
              Natural Mango Orchard Tree
              <span className="text-emerald-400 text-sm font-mono font-semibold">({treeProgress}%)</span>
            </h3>
            {/* Progress bar */}
            <div className="w-full sm:w-64 h-2.5 bg-white/10 rounded-full overflow-hidden mt-2">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-emerald-300 rounded-full transition-all duration-500"
                style={{ width: `${treeProgress}%` }}
              />
            </div>
            <p className="text-neutral-400 text-xs mt-1.5">
              Reach 100% to ship a <span className="text-emerald-300 font-semibold">Free 3kg Organic Harvest Box</span> to your door!
            </p>
          </div>
        </div>

        {/* Right: Water Droplets Balance & Actions */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Droplet Counter */}
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-black/40 border border-white/10">
            <Droplet className="w-4 h-4 text-cyan-400 fill-cyan-400/40" />
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block leading-none">
                Water Droplets
              </span>
              <span className="text-lg font-black text-white font-mono">{droplets} 💧</span>
            </div>
          </div>

          {/* Daily Claim Button */}
          <button
            onClick={handleClaimDaily}
            disabled={claimedToday}
            aria-label="Claim daily 15 water droplets"
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              claimedToday
                ? "bg-white/5 border border-white/10 text-neutral-500 cursor-not-allowed"
                : "bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/30 active:scale-95"
            }`}
          >
            {claimedToday ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Claimed Today
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Claim +15 💧
              </>
            )}
          </button>

          {/* Water Tree Button */}
          <button
            onClick={handleWaterTree}
            disabled={droplets < 10 || treeProgress >= 100}
            aria-label="Water your tree using 10 droplets"
            className={`px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 ${
              droplets < 10
                ? "bg-white/5 border border-white/10 text-neutral-500 cursor-not-allowed"
                : "bg-gradient-to-r from-emerald-500 to-emerald-600 text-neutral-950 hover:brightness-110 shadow-lg shadow-emerald-500/20 active:scale-95"
            }`}
          >
            <Sprout className="w-4 h-4" />
            Water Tree (-10 💧)
          </button>
        </div>
      </div>
    </div>
  );
}
