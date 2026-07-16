export interface WeatherData {
    temp: number;
    humidity: number;
    rainfall_mm_14d: number;
}

export interface WeatherPort {
    fetchWeather(lat: number, lng: number): Promise<WeatherData>;
}
