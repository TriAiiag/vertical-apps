"use client";

import { CompanionAction, FarmerContext } from "../_utils/farm-companion.utils";

interface ActionCardProps {
  action: CompanionAction;
  farmer: FarmerContext | null;
  onOpenCamera: () => void;
}

// ─── ACTION RESULT CARDS ───────────────────────────────────────────
export function ActionCard({ action, farmer, onOpenCamera }: ActionCardProps) {
  if (action.type === "show_orders") return (
    <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-4 space-y-2">
      <p className="text-amber-400 font-black text-xs uppercase tracking-widest">📦 This Week's Orders</p>
      <p className="text-white text-2xl font-black">{farmer?.weeklyOrders} orders</p>
      <div className="grid grid-cols-3 gap-2 text-xs">
        {[["AP", 8, "emerald"], ["Hyderabad", 12, "blue"], ["Bangalore", 3, "purple"]].map(([city, count, color]) => (
          <div key={city as string} className={`bg-${color}-500/10 border border-${color}-500/20 rounded-xl p-2 text-center`}>
            <p className={`text-${color}-400 font-black`}>{count}</p>
            <p className="text-neutral-500 text-[9px]">{city}</p>
          </div>
        ))}
      </div>
      <p className="text-emerald-400 font-black text-lg">Total: ₹{farmer?.totalRevenue}</p>
    </div>
  );

  if (action.type === "show_customers") return (
    <div className="bg-blue-500/10 border border-blue-500/20 rounded-2xl p-4 space-y-2">
      <p className="text-blue-400 font-black text-xs uppercase tracking-widest">👥 Your Customers</p>
      <div className="flex gap-3">
        <div className="flex-1 bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3 text-center">
          <p className="text-emerald-400 font-black text-xl">{farmer?.activeCustomers}</p>
          <p className="text-neutral-500 text-[10px]">Active</p>
        </div>
        <div className="flex-1 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 text-center">
          <p className="text-amber-400 font-black text-xl">{farmer?.sleepingCustomers}</p>
          <p className="text-neutral-500 text-[10px]">Sleeping</p>
        </div>
      </div>
    </div>
  );

  if (action.type === "show_crop_scan") return (
    <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-4 text-center space-y-3">
      <p className="text-emerald-400 font-black text-xs uppercase tracking-widest">📸 Crop Scan</p>
      <p className="text-neutral-300 text-sm">ఫోటో తీసి నాకు పంపండి — నేను చూస్తాను</p>
      <button
        onClick={onOpenCamera}
        className="w-full py-3 bg-emerald-500 text-black font-black text-sm rounded-xl hover:bg-emerald-400 active:scale-95 transition-all shadow-lg shadow-emerald-500/20"
      >
        📷 Photo Tiyandi
      </button>
    </div>
  );

  return null;
}
