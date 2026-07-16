"use client";

import React, { useState } from "react";
import { Timer, ShieldCheck, Users, Lock, Sparkles, CheckCircle2 } from "lucide-react";
import toast from "react-hot-toast";

import { getSupabaseBrowserClient } from "@/lib/supabase";
import { useRouter } from "next/navigation";

export function ReserveHarvestBanner() {
  const router = useRouter();
  const [reservedKilos, setReservedKilos] = useState<number>(320); // out of 500 kg
  const [hasReserved, setHasReserved] = useState<boolean>(false);

  const handleReserve = async () => {
    if (hasReserved) return;
    const supabase = getSupabaseBrowserClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      toast.error("Please sign in to your Jayeon account first to lock escrow deposits & reserve harvest batches!");
      router.push("/login?redirectTo=/store");
      return;
    }

    setReservedKilos((prev) => prev + 5);
    setHasReserved(true);
    toast.success("🌱 Reserved 5 kg! ₹50 escrow deposit locked at harvest floor price.");
  };

  const progressPercent = Math.min(100, Math.round((reservedKilos / 500) * 100));

  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-neutral-900 via-emerald-950/30 to-neutral-900 border border-emerald-500/20 p-5 sm:p-7 shadow-xl">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
        {/* Left info */}
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 shrink-0 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-2xl">
            🥭
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/30 text-[10px] font-black text-amber-300 uppercase tracking-wider flex items-center gap-1">
                <Timer className="w-3 h-3" />
                Upcoming Harvest • 10 Days Left
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-semibold text-emerald-400">
                100% Residue-Free
              </span>
            </div>

            <h3 className="text-white font-black text-lg sm:text-xl mt-1.5 tracking-tight">
              Natural Banganapalli Mangoes — Pre-Sale Escrow Pool
            </h3>
            <p className="text-neutral-400 text-xs sm:text-sm mt-1">
              Lock your family's share before harvest day. Direct from <span className="text-white font-semibold">Kranthi Farm Cluster</span>.
            </p>

            {/* Progress Bar */}
            <div className="mt-3">
              <div className="flex justify-between text-xs text-neutral-400 mb-1">
                <span>
                  Reserved: <strong className="text-white">{reservedKilos} kg</strong> / 500 kg batch
                </span>
                <span className="text-emerald-400 font-mono font-bold">{progressPercent}% Filled</span>
              </div>
              <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 rounded-full transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right action */}
        <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
          <div className="text-left sm:text-right">
            <span className="text-xs text-neutral-400 block">Pre-Sale Floor Price</span>
            <span className="text-2xl font-black text-white">₹120 <span className="text-xs font-normal text-neutral-400">/ kg</span></span>
          </div>

          <button
            onClick={handleReserve}
            disabled={hasReserved}
            aria-label="Reserve 5 kilograms with ₹50 deposit"
            className={`w-full sm:w-auto px-6 py-3 rounded-2xl font-extrabold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 ${
              hasReserved
                ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-default"
                : "bg-gradient-to-r from-amber-400 to-emerald-400 text-neutral-950 hover:brightness-110 shadow-lg shadow-emerald-500/20 active:scale-95"
            }`}
          >
            {hasReserved ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                5kg Reserved in Escrow
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                Lock ₹50 Deposit (Reserve 5 kg)
              </>
            )}
          </button>
          <span className="text-[10px] text-neutral-500">
            Escrow protected • Cancel anytime before harvest
          </span>
        </div>
      </div>
    </div>
  );
}
