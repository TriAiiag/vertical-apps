import React, { useEffect, useState } from 'react';
import { Star, ShieldCheck } from 'lucide-react';

const GATEWAY_URL = import.meta.env.VITE_GATEWAY_URL;
if (!GATEWAY_URL && import.meta.env.PROD)
    throw new Error('VITE_GATEWAY_URL must be set in production');
const GATEWAY = GATEWAY_URL || 'http://localhost:3000';

export interface VitalityTabProps {
  scanDate?: string;
  purityScore?: number;
  daysSinceHarvest?: number;
}

export const VitalityTab: React.FC<VitalityTabProps> = ({
  purityScore,
  daysSinceHarvest
}) => {
  // Dynamic calculation helper if props are provided
  // Truth Pass (#103): the device-clock fake (9.2 + (hour % 5) * 0.1 — a
  // freshness number that moved with the TIME OF DAY, not the food) is
  // REMOVED. No real harvest data -> no freshness number at all.
  const calculateDynamicScore = () => {
    if (purityScore != null && daysSinceHarvest != null) {
      const basePurity = purityScore > 1 ? purityScore / 100 : purityScore;
      const score = 10 * basePurity - (daysSinceHarvest * 0.5);
      return Number(Math.min(10, Math.max(1, score)).toFixed(1));
    }
    return null;
  };

  // Truth Pass: honest defaults — null means "not loaded / no data" and the
  // UI below hides those rows. The old defaults (100% pesticide-free, 200+
  // scans, 9.2/10 firmness) were fabricated before any fetch completed.
  const [stats, setStats] = useState<{
    totalScans?: number | null;
    scansPassed?: number | null;
    avgModelConfidence?: number | null;
    freshnessScore?: number | null;
  }>({});

  useEffect(() => {
    fetch(`${GATEWAY}/api/public/vitality-stats`)
      .then(r => r.json())
      .then(data => {
        // Truth Pass: the gateway now returns honest fields (totalScans,
        // scansPassed, avgModelConfidence). No pesticide-free %, no
        // nutrient-density label, no firmness signal — those were never
        // measured; confidence is labeled as confidence.
        setStats({
          totalScans: data.totalScans ?? null,
          scansPassed: data.scansPassed ?? null,
          avgModelConfidence: data.avgModelConfidence ?? null,
          freshnessScore: calculateDynamicScore(),
        });
      })
      .catch(err => console.error("Could not load vitality stats", err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="space-y-6 animate-fade-in">
      <div className="flex justify-between items-center px-4">
        <h2 className="text-xl font-black tracking-tight flex items-center gap-2">
          <Star size={24} className="text-emerald-500 fill-emerald-500" /> Quality Checks
        </h2>
      </div>

      <div className="bg-gradient-to-br from-emerald-600 to-emerald-900 rounded-[2.5rem] p-10 text-white shadow-2xl shadow-emerald-900/20 relative overflow-hidden group mx-4">
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 blur-[80px] rounded-full -mr-32 -mt-32 transition-transform group-hover:scale-110 duration-700" />
        <div className="relative z-10 space-y-8">
            <div className="flex items-center gap-6">
                <div className="w-20 h-20 bg-white/20 backdrop-blur-xl border border-white/30 rounded-3xl flex items-center justify-center shadow-inner">
                    <ShieldCheck size={40} className="text-white" />
                </div>
                <div>
                    <h3 className="text-2xl font-black leading-tight">AI Quality Checks</h3>
                    <p className="text-sm text-emerald-100/70 font-medium mt-1">
                      Our AI reviews farmer-submitted photos and field logs for chemical-risk signals. It is an assessment, not a lab test.
                    </p>
                </div>
            </div>

            {/* Truth Pass (#103): only real numbers from the gateway —
                scans run, scans that cleared review, and average model
                confidence labeled as exactly that. Rows hide when the
                data is missing. No pesticide %, no firmness, no
                "nutrient density" — none of it was ever measured. */}
            <div className="grid grid-cols-2 gap-4">
            {[
                { label: 'Scans Run', value: stats.totalScans != null ? String(stats.totalScans) : null, desc: 'AI quality checks' },
                { label: 'Cleared Review', value: stats.scansPassed != null ? String(stats.scansPassed) : null, desc: 'assessed low-risk' },
                { label: 'Freshness', value: stats.freshnessScore != null ? `${stats.freshnessScore}/10` : null, desc: 'from harvest data' },
            ].filter(stat => stat.value != null).map(stat => (
                <div key={stat.label} className="bg-white/10 backdrop-blur-md border border-white/10 rounded-[2rem] p-6 hover:bg-white/15 transition-all cursor-default">
                    <p className="text-[10px] font-black uppercase tracking-widest text-emerald-300/80 mb-1">{stat.label}</p>
                    <p className="text-3xl font-black tracking-tighter">{stat.value}</p>
                    <p className="text-[10px] font-medium text-emerald-100/40 mt-1">{stat.desc}</p>
                </div>
            ))}
            </div>

            <div className="bg-black/20 backdrop-blur-xl border border-white/10 rounded-3xl p-6">
                <p className="text-sm text-white/80 leading-relaxed font-medium">
                    Every listing goes through our AI review before it reaches you, and every product page carries the full disclaimer: the AI assesses submitted media, real-world conditions may vary, and JayeoneOS is a technology platform — not a certifier.
                </p>
            </div>
        </div>
      </div>
    </section>
  );
};
