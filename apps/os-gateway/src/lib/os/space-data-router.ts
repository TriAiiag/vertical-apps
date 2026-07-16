/**
 * SPACE DATA ROUTER (Phase 4.2.6 & 6.8: Global Infrastructure)
 * Satellite-Agnostic Engine that routes to the correct satellite provider based on GPS.
 * Normalizes all global data into the 10x10m Sovereign Mosaic format.
 */

export interface SovereignCoordinate {
    latitude: number;
    longitude: number;
}

export interface MosaicSatelliteData {
    source: 'ISRO_BHUVAN' | 'ESA_SENTINEL_2' | 'NASA_LANDSAT';
    resolution_meters: number;
    ndmi: number; // Normalized Difference Moisture Index
    ndvi: number; // Normalized Difference Vegetation Index
    timestamp: string;
    healing_required: boolean;
}

/**
 * Determines whether the coordinates are within the Indian subcontinent box.
 */
function isIndiaRegion(lat: number, lng: number): boolean {
    // Rough bounding box for India
    return (lat > 8.0 && lat < 37.0 && lng > 68.0 && lng < 97.0);
}

/**
 * Routes the raw coordinate request to the optimal Satellite API.
 */
export async function fetchSatelliteMosaic(coord: SovereignCoordinate): Promise<MosaicSatelliteData> {
    const timestamp = new Date().toISOString();

    // 1. Detect Location & Route
    if (isIndiaRegion(coord.latitude, coord.longitude)) {
        // Route to ISRO Bhuvan / Resourcesat API (Mock)
        // console.warn("[SpaceDataRouter]: India detected. Routing to ISRO Bhuvan Posi.");
        return {
            source: 'ISRO_BHUVAN',
            resolution_meters: 10, // Normalizing to our 10x10 grid
            ndmi: 65 + (Math.random() * 20),
            ndvi: 0.72,
            timestamp,
            healing_required: Math.random() > 0.8 // Random trigger for demo
        };
    } else {
        // Route to Global Sentinel-2 or Landsat API (Mock)
        // console.warn("[SpaceDataRouter]: Global Region detected. Routing to ESA Sentinel-2.");
        return {
            source: 'ESA_SENTINEL_2',
            resolution_meters: 10, // Normalizing to our 10x10 grid
            ndmi: 55 + (Math.random() * 30),
            ndvi: 0.65,
            timestamp,
            healing_required: Math.random() > 0.7
        };
    }
}
