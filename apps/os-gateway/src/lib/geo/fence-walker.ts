/**
 * PHASE 4.9: FENCE-WALKER BOUNDARY ENGINE
 * Implements Point-in-Polygon (PiP) logic for GPS coordinate verification.
 */

export interface Coordinate {
    lat: number;
    lng: number;
}

export interface PlotBoundary {
    id: string;
    ownerId: string;
    points: Coordinate[];
    isVerified: boolean;
}

/**
 * Ray-casting algorithm to determine if a point is inside a polygon.
 */
export function isInsidePlot(point: Coordinate, boundary: PlotBoundary): boolean {
    const { lat, lng } = point;
    let inside = false;
    const points = boundary.points;

    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const xi = points[i].lat, yi = points[i].lng;
        const xj = points[j].lat, yj = points[j].lng;

        const intersect = ((yi > lng) !== (yj > lng))
            && (lat < (xj - xi) * (lng - yi) / (yj - yi) + xi);

        if (intersect) inside = !inside;
    }

    return inside;
}

/**
 * Matches a coordinate to a specific plot from a list of boundaries.
 */
export function findMatchingPlot(point: Coordinate, boundaries: PlotBoundary[]): PlotBoundary | null {
    for (const boundary of boundaries) {
        if (isInsidePlot(point, boundary)) {
            return boundary;
        }
    }
    return null;
}
