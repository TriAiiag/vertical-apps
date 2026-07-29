/**
 * 🔧 Geometry Utilities (captured from external AI review, 2026-07-28)
 *
 * Pure functions for polygon validation, simplification, and area calculation.
 * These are the "right way" to handle GPS boundary data — captured now so
 * they're not forgotten between sessions.
 *
 * USAGE:
 *   import { simplifyPolygon, validatePolygon, calculateAreaHectares, calculateAreaAcres } from '@/lib/geo/geometry-utils';
 *
 * WHEN TO USE:
 *   - When a farmer submits a plot boundary (validate + simplify before storing)
 *   - When rendering multiple plots on a map (use simplified version for performance)
 *   - When calculating area for insurance/loan purposes (server-side, not client)
 *
 * DEFERRED (tracked in docs/gps-feature-roadmap.md):
 *   - PostGIS ST_Contains (server-side point-in-polygon for 1000+ plots)
 *   - EXIF GPS extraction (verify photo was taken on-farm)
 *   - Perimeter walk UI with watchPosition + speed-gate filtering
 */

export interface Coordinate {
    lat: number;
    lng: number;
}

export interface PolygonValidationResult {
    isValid: boolean;
    errors: string[];
    autoClosed: boolean;
    pointCount: number;
}

/**
 * Validates whether a single coordinate is a valid geographic latitude/longitude.
 * Latitude must be between -90 and 90, Longitude between -180 and 180.
 */
export function isValidCoordinate(coord: Coordinate): boolean {
    if (!coord || typeof coord.lat !== 'number' || typeof coord.lng !== 'number') {
        return false;
    }
    if (isNaN(coord.lat) || isNaN(coord.lng)) {
        return false;
    }
    return coord.lat >= -90 && coord.lat <= 90 && coord.lng >= -180 && coord.lng <= 180;
}

/**
 * Enforces counter-clockwise winding order for GeoJSON compliance.
 * Uses signed polygon area. If clockwise, reverses point order.
 */
export function ensureCounterClockwise(points: Coordinate[]): Coordinate[] {
    if (!points || points.length < 3) return points;

    let signedArea = 0;
    const isPolyClosed = isClosed(points);
    const pts = isPolyClosed ? points.slice(0, -1) : points;

    for (let i = 0; i < pts.length; i++) {
        const p1 = pts[i];
        const p2 = pts[(i + 1) % pts.length];
        signedArea += (p2.lng - p1.lng) * (p2.lat + p1.lat);
    }

    // In this Shoelace formulation: signedArea > 0 is Clockwise, < 0 is Counter-Clockwise.
    // If Clockwise (> 0), reverse the array.
    if (signedArea > 0) {
        const reversed = [...pts].reverse();
        return isPolyClosed ? [...reversed, { ...reversed[0] }] : reversed;
    }

    return points;
}

/**
 * Validates a polygon array for common GPS boundary issues.
 *
 * Checks:
 *   1. Minimum 3 unique points (triangle = smallest valid polygon)
 *   2. Auto-closes the polygon if first point ≠ last point
 *   3. Coordinate bounds validation (lat -90..90, lng -180..180)
 *   4. Detects self-intersections (figure-8 walks) — flagged, not rejected
 *
 * @param points - Array of {lat, lng} coordinates
 * @returns Validation result with auto-closed polygon if needed
 */
export function validatePolygon(points: Coordinate[]): { result: PolygonValidationResult; closedPoints: Coordinate[] } {
    const errors: string[] = [];
    let autoClosed = false;
    let closedPoints = [...points];

    if (!points || points.length < 3) {
        return {
            result: {
                isValid: false,
                errors: ['Polygon must have at least 3 points. Got ' + (points?.length || 0) + '.'],
                autoClosed: false,
                pointCount: points?.length || 0,
            },
            closedPoints: [],
        };
    }

    // Validate coordinate range for all points
    for (let i = 0; i < points.length; i++) {
        if (!isValidCoordinate(points[i])) {
            errors.push(`Invalid coordinate at index ${i}: lat=${points[i]?.lat}, lng=${points[i]?.lng}`);
        }
    }

    // Check if polygon is closed (first point === last point)
    const first = points[0];
    const last = points[points.length - 1];
    if (first.lat !== last.lat || first.lng !== last.lng) {
        closedPoints = [...points, { ...first }]; // Auto-close
        autoClosed = true;
    }

    // Check for minimum viable polygon (3 unique points + closing = 4)
    if (closedPoints.length < 4) {
        errors.push('Polygon is too small. Need at least 3 unique points forming a closed shape.');
    }

    // Check for self-intersection (simplified — flags potential figure-8s)
    if (closedPoints.length > 6) {
        const hasSelfIntersection = detectSimpleSelfIntersection(closedPoints);
        if (hasSelfIntersection) {
            errors.push('Warning: Polygon may have self-intersection (figure-8). Review the boundary on the map.');
        }
    }

    return {
        result: {
            isValid: errors.filter(e => !e.startsWith('Warning')).length === 0,
            errors,
            autoClosed,
            pointCount: closedPoints.length,
        },
        closedPoints,
    };
}

/**
 * Simplifies a polygon using the Ramer-Douglas-Peucker (RDP) algorithm.
 *
 * Reduces raw GPS pings to clean corner points, saving ~95% payload size.
 *
 * @param points - Array of {lat, lng} coordinates
 * @param epsilon - Simplification tolerance in degrees (default: 0.0001 ≈ 11m)
 * @returns Simplified array of coordinates
 */
export function simplifyPolygon(points: Coordinate[], epsilon: number = 0.0001): Coordinate[] {
    if (points.length < 3) return points;

    // Keep first and last points
    const keep = new Set<number>([0, points.length - 1]);
    const stack: Array<[number, number]> = [[0, points.length - 1]];

    while (stack.length > 0) {
        const [start, end] = stack.pop()!;
        let maxDist = 0;
        let maxIndex = 0;

        for (let i = start + 1; i < end; i++) {
            const dist = perpendicularDistance(points[i], points[start], points[end]);
            if (dist > maxDist) {
                maxIndex = i;
                maxDist = dist;
            }
        }

        if (maxDist > epsilon) {
            keep.add(maxIndex);
            stack.push([start, maxIndex]);
            stack.push([maxIndex, end]);
        }
    }

    return Array.from(keep)
        .sort((a, b) => a - b)
        .map(i => points[i]);
}

/**
 * Calculates the perpendicular distance from a point to a line segment.
 * Used internally by simplifyPolygon (RDP algorithm).
 */
function perpendicularDistance(point: Coordinate, lineStart: Coordinate, lineEnd: Coordinate): number {
    if (lineStart.lat === lineEnd.lat && lineStart.lng === lineEnd.lng) {
        return haversineDistance(point, lineStart);
    }

    const dx = lineEnd.lng - lineStart.lng;
    const dy = lineEnd.lat - lineStart.lat;
    const lengthSquared = dx * dx + dy * dy;

    if (lengthSquared === 0) return haversineDistance(point, lineStart);

    let t = ((point.lng - lineStart.lng) * dx + (point.lat - lineStart.lat) * dy) / lengthSquared;
    t = Math.max(0, Math.min(1, t));

    const projection: Coordinate = {
        lat: lineStart.lat + t * dy,
        lng: lineStart.lng + t * dx,
    };

    return haversineDistance(point, projection);
}

/**
 * Calculates the Haversine distance between two coordinates in meters.
 */
export function haversineDistance(a: Coordinate, b: Coordinate): number {
    const R = 6371000; // Earth radius in meters
    const toRad = (deg: number) => deg * Math.PI / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);

    const h = Math.sin(dLat / 2) ** 2 +
              Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

    return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Calculates the area of a polygon in hectares using the Shoelace formula
 * adapted for geographic coordinates.
 *
 * @param points - Array of {lat, lng} coordinates (closed or unclosed)
 * @returns Area in hectares
 */
export function calculateAreaHectares(points: Coordinate[]): number {
    if (points.length < 3) return 0;

    const closed = isClosed(points) ? points : [...points, points[0]];
    const R = 6378137; // Earth radius in meters (WGS84)
    const toRad = (deg: number) => deg * Math.PI / 180;

    let area = 0;
    for (let i = 0; i < closed.length - 1; i++) {
        const p1 = closed[i];
        const p2 = closed[i + 1];
        area += toRad(p2.lng - p1.lng) * (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
    }
    area = Math.abs(area * R * R / 2);

    return area / 10000;
}

/**
 * Calculates the area of a polygon in acres.
 * Converts hectares to acres (1 Hectare = 2.47105 Acres).
 *
 * @param points - Array of {lat, lng} coordinates
 * @returns Area in acres
 */
export function calculateAreaAcres(points: Coordinate[]): number {
    const hectares = calculateAreaHectares(points);
    return hectares * 2.47105;
}

/**
 * Calculates the centroid (geometric center) of a polygon.
 */
export function calculateCentroid(points: Coordinate[]): Coordinate {
    if (points.length === 0) return { lat: 0, lng: 0 };
    if (points.length === 1) return points[0];

    let latSum = 0;
    let lngSum = 0;
    for (const p of points) {
        latSum += p.lat;
        lngSum += p.lng;
    }

    return {
        lat: latSum / points.length,
        lng: lngSum / points.length,
    };
}

/**
 * Pre-checks battery status before starting a perimeter walk.
 * Warns farmer if battery is below 15%.
 */
export async function checkBatteryBeforeWalk(): Promise<{ isLow: boolean; level: number | null; warning: string | null }> {
    try {
        if ('getBattery' in navigator) {
            const battery = await (navigator as any).getBattery();
            const level = battery.level; // 0.0 to 1.0
            if (level !== undefined && level < 0.15) {
                return {
                    isLow: true,
                    level: Math.round(level * 100),
                    warning: `బ్యాటరీ ${Math.round(level * 100)}% మాత్రమే ఉంది. ఫారమ్ హద్దు నడవడానికి చార్జ్ చేసుకోండి. (Battery at ${Math.round(level * 100)}%. Charge phone before walking plot boundary.)`,
                };
            }
            return { isLow: false, level: Math.round((level || 1) * 100), warning: null };
        }
    } catch (err) {
        console.warn('[BatteryCheck] Battery status API unavailable:', err);
    }
    return { isLow: false, level: null, warning: null };
}

/**
 * Generates an idempotency key derived from phone, point count, and first point coordinates.
 * Prevents double-tap duplicate submissions.
 */
export function generateIdempotencyKey(phone: string, points: Coordinate[]): string {
    const pCount = points?.length || 0;
    const firstLat = points && points[0] ? points[0].lat.toFixed(4) : '0';
    const firstLng = points && points[0] ? points[0].lng.toFixed(4) : '0';
    return `idempotency_${phone}_${pCount}_${firstLat}_${firstLng}`;
}

/**
 * Maps raw browser Geolocation errors to user-friendly Telugu + English messages.
 */
export function handleGPSError(err: any): string {
    if (!err) return 'GPS సిగ్నల్ లభించలేదు. (GPS signal unavailable.)';

    const code = err.code;
    const message = err.message || '';

    if (code === 1 || message.includes('denied')) {
        return 'GPS అనుమతి నిరాకరించబడింది. ఫోన్ సెట్టింగ్స్‌లో Location Permission ఇవ్వండి. (GPS permission denied. Enable Location in Settings.)';
    }
    if (code === 2 || message.includes('unavailable')) {
        return 'GPS సిగ్నల్ బలహీనంగా ఉంది. ఆరుబయట నిలబడి మళ్లీ ప్రయత్నించండి. (Weak GPS signal. Stand under open sky and retry.)';
    }
    if (code === 3 || message.includes('timeout')) {
        return 'GPS సమయం దాటిపోయింది. మళ్లీ ప్రయత్నించండి. (GPS request timed out. Retry.)';
    }

    return `GPS పొరపాటు: ${message || 'సిగ్నల్ అందడం లేదు.'} (GPS Error: ${message || 'No signal.'})`;
}

/**
 * Checks if a polygon is closed (first point === last point).
 */
function isClosed(points: Coordinate[]): boolean {
    if (points.length < 2) return false;
    const first = points[0];
    const last = points[points.length - 1];
    return first.lat === last.lat && first.lng === last.lng;
}

/**
 * Simple self-intersection detection (heuristic, not exhaustive).
 */
function detectSimpleSelfIntersection(points: Coordinate[]): boolean {
    const n = points.length;
    for (let i = 0; i < n - 1; i++) {
        for (let j = i + 2; j < n - 1; j++) {
            if (j === n - 2 && i === 0) continue;
            if (segmentsIntersect(points[i], points[i + 1], points[j], points[j + 1])) {
                return true;
            }
        }
    }
    return false;
}

function segmentsIntersect(p1: Coordinate, p2: Coordinate, p3: Coordinate, p4: Coordinate): boolean {
    const d1 = crossProduct(p3, p4, p1);
    const d2 = crossProduct(p3, p4, p2);
    const d3 = crossProduct(p1, p2, p3);
    const d4 = crossProduct(p1, p2, p4);

    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
        ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
        return true;
    }

    return false;
}

function crossProduct(p1: Coordinate, p2: Coordinate, p3: Coordinate): number {
    return (p2.lng - p1.lng) * (p3.lat - p1.lat) - (p2.lat - p1.lat) * (p3.lng - p1.lng);
}
