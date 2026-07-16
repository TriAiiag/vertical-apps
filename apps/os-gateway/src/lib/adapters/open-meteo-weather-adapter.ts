import { WeatherPort, WeatherData } from "../ports/weather-port";

export class OpenMeteoWeatherAdapter implements WeatherPort {
    async fetchWeather(lat: number, lng: number): Promise<WeatherData> {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,precipitation&daily=precipitation_sum&timezone=auto&forecast_days=14`;
        try {
            const res = await fetch(url);
            const d = await res.json();
            const current = d.current;
            const daily = d.daily;
            const rainfall_14d = daily?.precipitation_sum?.reduce((a: number, b: number) => a + b, 0) || 0;
            
            return {
                temp: current?.temperature_2m ?? 32,
                humidity: current?.relative_humidity_2m ?? 65,
                rainfall_mm_14d: rainfall_14d
            };
        } catch (e) {
            console.warn('[OpenMeteoAdapter] OpenMeteo fetch failed, using fallbacks:', e);
            return { temp: 32, humidity: 65, rainfall_mm_14d: 0 };
        }
    }
}
