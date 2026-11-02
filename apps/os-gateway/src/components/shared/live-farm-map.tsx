"use client";

import { useEffect, useState } from "react";
import { MapPin, Activity, ShieldCheck, AlertCircle } from "lucide-react";

interface FarmPin {
  id: string;
  name: string;
  lat: number;
  lng: number;
  disease: string;
  vitality: number;
  date: string;
  status: "healing" | "treating";
}

export function LiveFarmMap() {
  const [pins, setPins] = useState<FarmPin[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePin, setActivePin] = useState<FarmPin | null>(null);

  useEffect(() => {
    async function fetchFarms() {
      try {
        const res = await fetch('/api/public/farms');
        const data = await res.json();
        if (data.success && data.pins) {
          setPins(data.pins);
        }
      } catch (err) {
        console.error("Failed to load map data:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchFarms();
    
    // Refresh map every 20 seconds
    const interval = setInterval(fetchFarms, 20000);
    return () => clearInterval(interval);
  }, []);

  // Normalize coordinates to fit a rough central India/AP grid
  // In a real app we would use Mapbox GL JS, but this custom plot looks sleek and requires 0 dependencies.
  const mapCenterLat = 14.5;
  const mapCenterLng = 77.5;
  
  const getX = (lng: number) => {
    return 50 + (lng - mapCenterLng) * 20; // 50 is center %
  };
  const getY = (lat: number) => {
    return 50 - (lat - mapCenterLat) * 20; // 50 is center %, inverted Y
  };

  return (
    <div className="w-full relative bg-neutral-900 border border-white/10 rounded-3xl overflow-hidden shadow-2xl h-[500px]">
      {/* Dynamic Grid Background representing the OS 'Scanner' */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:40px_40px] pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-t from-emerald-950/40 to-transparent pointer-events-none" />

      {/* Header overlay */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-3 backdrop-blur-md bg-black/40 border border-white/10 px-4 py-2 rounded-full">
        <Activity className="text-emerald-400 animate-pulse" size={16} />
        <span className="text-sm font-medium text-emerald-100">Farm Map (schematic)</span>
        <span className="bg-emerald-500/20 text-emerald-400 text-xs px-2 py-0.5 rounded-full">{pins.length} Farms Mapped</span>
      </div>

      {loading ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-t-2 border-emerald-500 animate-spin" />
        </div>
      ) : pins.length === 0 ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center z-10 pointer-events-none">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center mb-3">
            <MapPin className="text-neutral-500" size={22} />
          </div>
          <p className="text-neutral-300 font-semibold text-sm max-w-sm">
            ఫీల్డ్ స్కాన్‌లు ఇంకా నమోదు కాలేదు
          </p>
          <p className="text-neutral-500 text-xs mt-1 max-w-md">
            No field disease scans recorded yet. Pins appear as farmers scan crop health.
          </p>
        </div>
      ) : (
        <div className="absolute inset-0 w-full h-full p-8 relative">
            {/* The Pins */}
            {pins.map((pin) => {
              const x = getX(pin.lng);
              const y = getY(pin.lat);
              const isTreating = pin.status === "treating";

              return (
                <div 
                  key={pin.id}
                  className="absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer group"
                  style={{ left: `${Math.max(5, Math.min(x, 95))}%`, top: `${Math.max(5, Math.min(y, 95))}%` }}
                  onMouseEnter={() => setActivePin(pin)}
                  onMouseLeave={() => setActivePin(null)}
                >
                  {/* Ping Animation effect */}
                  <div className={`absolute inset-0 rounded-full animate-ping opacity-30 ${isTreating ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ padding: '12px', margin: '-12px'}} />
                  
                  {/* The actual dot */}
                  <div className={`relative z-10 w-4 h-4 rounded-full border-2 border-neutral-900 shadow-[0_0_15px_rgba(0,0,0,0.5)] flex items-center justify-center ${isTreating ? 'bg-amber-400' : 'bg-emerald-400'}`}>
                    <div className="w-1.5 h-1.5 bg-white rounded-full opacity-70" />
                  </div>

                  {/* Tooltip Hover */}
                  <div className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-48 bg-black/80 backdrop-blur-xl border ${isTreating ? 'border-amber-500/30' : 'border-emerald-500/30'} rounded-xl p-3 shadow-xl transition-all duration-200 pointer-events-none ${activePin?.id === pin.id ? 'opacity-100 translate-y-0 visible z-50' : 'opacity-0 translate-y-2 invisible z-0'}`}>
                    <div className="flex items-center justify-between mb-2">
                       <span className="font-bold text-white text-sm">{pin.name}'s Farm</span>
                       {isTreating ? <AlertCircle size={14} className="text-amber-400"/> : <ShieldCheck size={14} className="text-emerald-400"/>}
                    </div>
                    <div className="flex justify-between items-center text-xs mb-1">
                      <span className="text-neutral-400">Status</span>
                      <span className={isTreating ? "text-amber-400" : "text-emerald-400"}>
                        {isTreating ? "Treatment Active" : "Healing"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-neutral-400">Vitality</span>
                      <span className="text-white font-mono">{pin.vitality}%</span>
                    </div>
                    <div className="mt-2 pt-2 border-t border-white/10 text-[10px] text-neutral-500 font-mono">
                       GPS: {(pin.lat).toFixed(4)}, {(pin.lng).toFixed(4)}
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
