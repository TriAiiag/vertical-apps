import { Search, TrendingUp, MessageSquare, Globe, Flame } from "lucide-react";

interface SearchFormProps {
  crop: string;
  setCrop: (v: string) => void;
  problem: string;
  setProblem: (v: string) => void;
  onSubmit: () => void;
}

export function SearchForm({ crop, setCrop, problem, setProblem, onSubmit }: SearchFormProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="search-crop" className="text-neutral-500 text-[10px] font-black uppercase tracking-widest block mb-1.5">
            Crop *
          </label>
          <input
            id="search-crop"
            value={crop}
            onChange={e => setCrop(e.target.value)}
            placeholder="Tomato, Gongura..."
            className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2.5 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-red-500/40 transition-colors"
          />
        </div>
        <div>
          <label htmlFor="search-problem" className="text-neutral-500 text-[10px] font-black uppercase tracking-widest block mb-1.5">
            Problem *
          </label>
          <input
            id="search-problem"
            value={problem}
            onChange={e => setProblem(e.target.value)}
            placeholder="Leaf curl, Aphid..."
            className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2.5 text-white text-sm placeholder:text-neutral-600 outline-none focus:border-red-500/40 transition-colors"
          />
        </div>
      </div>

      {/* Signal explanation */}
      <div className="grid grid-cols-2 gap-2">
        {[
          { icon: TrendingUp, label: "Like/view ratio", desc: ">10% = trusted", color: "text-blue-400" },
          { icon: MessageSquare, label: "Outcome comments", desc: "\"tried it\" signals", color: "text-green-400" },
          { icon: Globe, label: "Cross-source match", desc: "Independent discoveries", color: "text-violet-400" },
          { icon: Flame, label: "Convergence score", desc: "Same remedy, many sources", color: "text-amber-400" },
        ].map(({ icon: Icon, label, desc, color }) => (
          <div key={label} className="flex items-start gap-2 p-2 bg-white/[0.02] rounded-xl border border-white/[0.04]">
            <Icon size={12} className={`${color} mt-0.5 shrink-0`} />
            <div>
              <p className="text-white text-[10px] font-bold">{label}</p>
              <p className="text-neutral-600 text-[9px]">{desc}</p>
            </div>
          </div>
        ))}
      </div>

      <button
        onClick={onSubmit}
        disabled={!crop.trim() || !problem.trim()}
        className="w-full py-4 bg-red-500/80 hover:bg-red-500 text-white font-black text-sm uppercase tracking-widest rounded-2xl transition-all shadow-lg shadow-red-500/15 disabled:opacity-40 flex items-center justify-center gap-2"
      >
        <Search size={16} />
        Collect From Internet
      </button>
    </div>
  );
}
