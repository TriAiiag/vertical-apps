'use client';

import { AlertTriangle } from "lucide-react";
import { useWeather } from "@/lib/providers/WeatherProvider";

export function FarmAlertBanner() {
    const { weather } = useWeather();

    // Only show if we have real data and it's a High Heat Event (>38°C)
    if (!weather || !weather.isHighHeatEvent) return null;

    return (
        <div className="w-full bg-red-600/90 text-white py-2 px-4 flex items-center justify-center gap-3 z-[100] relative backdrop-blur-sm border-b border-red-500">
            <AlertTriangle size={16} className="animate-pulse" />
            <p className="text-xs font-bold uppercase tracking-widest text-center">
                ⚠️ EXTREME HEAT ALERT ({weather.temp.toFixed(1)}°C): Increase Irrigation Frequency in {weather.location}.
            </p>
        </div>
    );
}
