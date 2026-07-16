'use client';

import React, { createContext, useContext, useState } from 'react';

interface WeatherData {
    temp: number;
    humidity?: number;
    location?: string;
    isHighHeatEvent: boolean;
}

interface WeatherContextType {
    weather: WeatherData | null;
}

const WeatherContext = createContext<WeatherContextType | undefined>(undefined);

export function WeatherProvider({ 
    children, 
    initialWeather 
}: { 
    children: React.ReactNode;
    initialWeather: WeatherData | null;
}) {
    const [weather] = useState<WeatherData | null>(initialWeather);

    return (
        <WeatherContext.Provider value={{ weather }}>
            {children}
        </WeatherContext.Provider>
    );
}

export const useWeather = () => {
    const context = useContext(WeatherContext);
    if (context === undefined) {
        // Fallback for safety if hook is used outside provider
        return { weather: null };
    }
    return context;
};
