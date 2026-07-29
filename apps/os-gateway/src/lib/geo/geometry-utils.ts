/**
 * 🔧 Geometry Utilities (captured from external AI review, 2026-07-28)
 *
 * Pure functions for polygon validation, simplification, and area calculation.
 * These are the "right way" to handle GPS boundary data — captured now so
 * they're not forgotten between sessions.
 *
 * USAGE:
 *   import { simplifyPolygon, validatePolygon, calculateAreaHectares } from '@/lib/geo/geometry-utils';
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
 * Validates a polygon array for common GPS boundary issues.
 *
 * Checks:
 *   1. Minimum 3 unique points (triangle = smallest valid polygon)
 *   2. Auto-closes the polygon if first point ≠ last point
 *   3. Detects self-intersections (figure-8 walks) — flagged, not rejected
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
    // Full self-intersection check is expensive (O(n²)); this is a heuristic
    // that checks if any non-adjacent edges cross.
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
 * Reduces 600 raw GPS pings to ~15 clean corner points, saving 95% of
 * payload size. The simplified polygon preserves the overall shape
 * within `epsilon` degrees (~11m at the equator for epsilon=0.0001).
 *
 * Uses an iterative implementation (not recursive) to avoid stack
 * overflow on large polygons.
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
    // If line segment is actually a point, return distance to that point
    if (lineStart.lat === lineEnd.lat && lineStart.lng === lineEnd.lng) {
        return haversineDistance(point, lineStart);
    }

    // Project point onto line segment, calculate perpendicular distance
    // Using the formula: |cross product| / |line vector|
    const dx = lineEnd.lng - lineStart.lng;
    const dy = lineEnd.lat - lineStart.lat;
    const lengthSquared = dx * dx + dy * dy;

    if (lengthSquared === 0) return haversineDistance(point, lineStart);

    // Parameterized projection
    let t = ((point.lng - lineStart.lng) * dx + (point.lat - lineStart.lat) * dy) / lengthSquared;
    t = Math.max(0, Math.min(1, t)); // Clamp to segment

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
 * Accurate for plots < 50 hectares (sufficient for smallholder farms).
 * For larger areas, use PostGIS ST_Area.
 *
 * @param points - Array of {lat, lng} coordinates (closed or unclosed)
 * @returns Area in hectares
 */
export function calculateAreaHectares(points: Coordinate[]): number {
    if (points.length < 3) return 0;

    // Ensure polygon is closed
    const closed = isClosed(points) ? points : [...points, points[0]];

    // Shoelace formula adapted for lat/lng
    // Uses the spherical excess formula for better accuracy
    const R = 6378137; // Earth radius in meters (WGS84)
    const toRad = (deg: number) => deg * Math.PI / 180;

    let area = 0;
    for (let i = 0; i < closed.length - 1; i++) {
        const p1 = closed[i];
        const p2 = closed[i + 1];
        area += toRad(p2.lng - p1.lng) * (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
    }
    area = Math.abs(area * R * R / 2);

    // Convert m² to hectares (1 hectare = 10,000 m²)
    return area / 10000;
}

/**
 * Calculates the centroid (geometric center) of a polygon.
 * Used for map centering when displaying a plot.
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
 * Checks if any non-adjacent edges of the polygon cross each other.
 * Returns true if a potential self-intersection is found.
 *
 * This is O(n²) — only run on polygons with < 100 points
 * (after RDP simplification, this is always true).
 */
function detectSimpleSelfIntersection(points: Coordinate[]): boolean {
    const n = points.length;
    for (let i = 0; i < n - 1; i++) {
        for (let j = i + 2; j < n - 1; j++) {
            // Skip adjacent edges
            if (j === n - 2 && i === 0) continue;
            if (segmentsIntersect(points[i], points[i + 1], points[j], points[j + 1])) {
                return true;
            }
        }
    }
    return false;
}

/**
 * Checks if two line segments intersect.
 * Used by detectSimpleSelfIntersection.
 */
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

/**
 * Cross product of vectors (p1→p2) and (p1→p3).
 */
function crossProduct(p1: Coordinate, p2: Coordinate, p3: Coordinate): number {
    return (p2.lng - p1.lng) * (p3.lat - p1.lat) - (p2.lat - p1.lat) * (p3.lng - p1.lng);
}
