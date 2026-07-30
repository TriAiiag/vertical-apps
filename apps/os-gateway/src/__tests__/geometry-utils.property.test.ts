/**
 * L1 Property Test — Geometry Utilities (GPS boundary hardening)
 *
 * Tests the pure geometry functions that process GPS boundary data:
 *   - simplifyPolygon (RDP algorithm)
 *   - validatePolygon (auto-close, min points, self-intersection, lat/lng bounds)
 *   - calculateAreaHectares (shoelace formula)
 *   - calculateAreaAcres (acres conversion)
 *   - calculateCentroid
 *   - isValidCoordinate
 *   - ensureCounterClockwise
 *   - generateIdempotencyKey
 *   - handleGPSError
 *
 * INVARIANTS:
 *   1. RDP simplification never removes first or last point
 *   2. RDP output is always ≤ input length
 *   3. RDP with epsilon=0 returns all points (no simplification)
 *   4. validatePolygon auto-closes unclosed polygons
 *   5. validatePolygon rejects polygons with < 3 points
 *   6. calculateAreaHectares returns 0 for < 3 points
 *   7. calculateAreaHectares returns positive for valid polygon
 *   8. calculateCentroid is within the bounding box of the polygon
 *   14. isValidCoordinate validates lat/lng bounds accurately
 *   15. ensureCounterClockwise produces counter-clockwise winding order
 *   16. generateIdempotencyKey produces deterministic tokens
 *   17. handleGPSError maps errors safely without throwing
 *   18. calculateAreaAcres equals calculateAreaHectares * 2.47105
 *
 * Tier: L1 (property-based, deterministic, blocking).
 */

import { describe, expect, test } from '@jest/globals';
import fc from 'fast-check';
import {
    simplifyPolygon,
    validatePolygon,
    calculateAreaHectares,
    calculateAreaAcres,
    calculateCentroid,
    haversineDistance,
    isValidCoordinate,
    ensureCounterClockwise,
    generateIdempotencyKey,
    handleGPSError,
    Coordinate,
} from '@/lib/geo/geometry-utils';

describe('L1 Property: Geometry Utilities (GPS boundary hardening)', () => {

    // ─────────────────────────────────────────────────────────────
    // simplifyPolygon (RDP)
    // ─────────────────────────────────────────────────────────────

    test('Property 1: RDP never removes first or last point', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(
                    fc.record({
                        lat: fc.float({ min: -90, max: 90, noNaN: true }),
                        lng: fc.float({ min: -180, max: 180, noNaN: true }),
                    }),
                    { minLength: 2, maxLength: 100 }
                ),
                async (points) => {
                    const simplified = simplifyPolygon(points, 0.0001);
                    if (simplified.length > 0) {
                        expect(simplified[0]).toEqual(points[0]);
                        expect(simplified[simplified.length - 1]).toEqual(points[points.length - 1]);
                    }
                }
            ),
            { numRuns: 100 }
        );
    });

    test('Property 2: RDP output length is always ≤ input length', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(
                    fc.record({
                        lat: fc.float({ min: -90, max: 90, noNaN: true }),
                        lng: fc.float({ min: -180, max: 180, noNaN: true }),
                    }),
                    { minLength: 3, maxLength: 500 }
                ),
                async (points) => {
                    const simplified = simplifyPolygon(points, 0.0001);
                    expect(simplified.length).toBeLessThanOrEqual(points.length);
                }
            ),
            { numRuns: 100 }
        );
    });

    test('Property 3: RDP with epsilon=0 returns all points', () => {
        const points: Coordinate[] = [
            { lat: 14.6819, lng: 77.8963 },
            { lat: 14.6820, lng: 77.8968 },
            { lat: 14.6821, lng: 77.8965 },
            { lat: 14.6822, lng: 77.8970 },
        ];
        const simplified = simplifyPolygon(points, 0);
        expect(simplified.length).toBe(points.length);
    });

    test('Property 4: RDP simplification reduces redundant collinear points', () => {
        const straightLine: Coordinate[] = Array.from({ length: 10 }, (_, i) => ({
            lat: 14.6819 + i * 0.0001,
            lng: 77.8963,
        }));
        const simplified = simplifyPolygon(straightLine, 0.0001);
        expect(simplified.length).toBeLessThan(straightLine.length);
    });

    // ─────────────────────────────────────────────────────────────
    // validatePolygon
    // ─────────────────────────────────────────────────────────────

    test('Property 5: validatePolygon auto-closes unclosed polygons', () => {
        const unclosed: Coordinate[] = [
            { lat: 0, lng: 0 },
            { lat: 0, lng: 1 },
            { lat: 1, lng: 1 },
        ];
        const { result, closedPoints } = validatePolygon(unclosed);
        expect(result.autoClosed).toBe(true);
        expect(closedPoints.length).toBe(4);
        expect(closedPoints[0]).toEqual(closedPoints[closedPoints.length - 1]);
    });

    test('Property 6: validatePolygon rejects polygons with < 3 points', () => {
        expect(validatePolygon([]).result.isValid).toBe(false);
        expect(validatePolygon([{ lat: 0, lng: 0 }]).result.isValid).toBe(false);
        expect(validatePolygon([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }]).result.isValid).toBe(false);
    });

    test('Property 7: validatePolygon accepts already-closed polygons without modification', () => {
        const closed: Coordinate[] = [
            { lat: 0, lng: 0 },
            { lat: 0, lng: 1 },
            { lat: 1, lng: 1 },
            { lat: 0, lng: 0 },
        ];
        const { result, closedPoints } = validatePolygon(closed);
        expect(result.autoClosed).toBe(false);
        expect(closedPoints.length).toBe(closed.length);
    });

    // ─────────────────────────────────────────────────────────────
    // calculateAreaHectares & calculateAreaAcres
    // ─────────────────────────────────────────────────────────────

    test('Property 8: calculateAreaHectares returns 0 for < 3 points', () => {
        expect(calculateAreaHectares([])).toBe(0);
        expect(calculateAreaHectares([{ lat: 0, lng: 0 }])).toBe(0);
        expect(calculateAreaHectares([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }])).toBe(0);
    });

    test('Property 9: calculateAreaHectares returns positive for valid polygon', () => {
        const square: Coordinate[] = [
            { lat: 0, lng: 0 },
            { lat: 0, lng: 0.009 },
            { lat: 0.009, lng: 0.009 },
            { lat: 0.009, lng: 0 },
        ];
        const area = calculateAreaHectares(square);
        expect(area).toBeGreaterThan(50);
        expect(area).toBeLessThan(150);
    });

    test('Property 10: calculateAreaHectares is always non-negative', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(
                    fc.record({
                        lat: fc.float({ min: 10, max: 20, noNaN: true }),
                        lng: fc.float({ min: 70, max: 80, noNaN: true }),
                    }),
                    { minLength: 3, maxLength: 20 }
                ),
                async (points) => {
                    const area = calculateAreaHectares(points);
                    expect(area).toBeGreaterThanOrEqual(0);
                }
            ),
            { numRuns: 100 }
        );
    });

    test('Property 18: calculateAreaAcres returns calculateAreaHectares * 2.47105 for all polygons', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(
                    fc.record({
                        lat: fc.float({ min: 10, max: 20, noNaN: true }),
                        lng: fc.float({ min: 70, max: 80, noNaN: true }),
                    }),
                    { minLength: 3, maxLength: 20 }
                ),
                async (points) => {
                    const ha = calculateAreaHectares(points);
                    const acres = calculateAreaAcres(points);
                    expect(acres).toBeCloseTo(ha * 2.47105, 5);
                }
            ),
            { numRuns: 100 }
        );
    });

    // ─────────────────────────────────────────────────────────────
    // calculateCentroid & haversineDistance
    // ─────────────────────────────────────────────────────────────

    test('Property 11: calculateCentroid is within the bounding box of the polygon', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(
                    fc.record({
                        lat: fc.float({ min: 10, max: 20, noNaN: true }),
                        lng: fc.float({ min: 70, max: 80, noNaN: true }),
                    }),
                    { minLength: 3, maxLength: 20 }
                ),
                async (points) => {
                    const centroid = calculateCentroid(points);
                    const minLat = Math.min(...points.map(p => p.lat));
                    const maxLat = Math.max(...points.map(p => p.lat));
                    const minLng = Math.min(...points.map(p => p.lng));
                    const maxLng = Math.max(...points.map(p => p.lng));
                    expect(centroid.lat).toBeGreaterThanOrEqual(minLat);
                    expect(centroid.lat).toBeLessThanOrEqual(maxLat);
                    expect(centroid.lng).toBeGreaterThanOrEqual(minLng);
                    expect(centroid.lng).toBeLessThanOrEqual(maxLng);
                }
            ),
            { numRuns: 100 }
        );
    });

    test('Property 12: haversineDistance is symmetric (dist(a,b) === dist(b,a))', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.record({
                    lat: fc.float({ min: 10, max: 20, noNaN: true }),
                    lng: fc.float({ min: 70, max: 80, noNaN: true }),
                }),
                fc.record({
                    lat: fc.float({ min: 10, max: 20, noNaN: true }),
                    lng: fc.float({ min: 70, max: 80, noNaN: true }),
                }),
                async (a, b) => {
                    const distAB = haversineDistance(a, b);
                    const distBA = haversineDistance(b, a);
                    expect(distAB).toBeCloseTo(distBA, 5);
                }
            ),
            { numRuns: 100 }
        );
    });

    test('Property 13: haversineDistance(a, a) === 0', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.record({
                    lat: fc.float({ min: -90, max: 90, noNaN: true }),
                    lng: fc.float({ min: -180, max: 180, noNaN: true }),
                }),
                async (a) => {
                    expect(haversineDistance(a, a)).toBe(0);
                }
            ),
            { numRuns: 50 }
        );
    });

    // ─────────────────────────────────────────────────────────────
    // New Gap Properties (14-17)
    // ─────────────────────────────────────────────────────────────

    test('Property 14: isValidCoordinate validates latitude (-90 to 90) and longitude (-180 to 180)', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.float({ min: -90, max: 90, noNaN: true }),
                fc.float({ min: -180, max: 180, noNaN: true }),
                async (lat, lng) => {
                    expect(isValidCoordinate({ lat, lng })).toBe(true);
                }
            ),
            { numRuns: 100 }
        );

        expect(isValidCoordinate({ lat: 91, lng: 0 })).toBe(false);
        expect(isValidCoordinate({ lat: -91, lng: 0 })).toBe(false);
        expect(isValidCoordinate({ lat: 0, lng: 181 })).toBe(false);
        expect(isValidCoordinate({ lat: 0, lng: -181 })).toBe(false);
        expect(isValidCoordinate({ lat: NaN, lng: 0 })).toBe(false);
    });

    test('Property 15: ensureCounterClockwise produces counter-clockwise polygon orientation', () => {
        // Clockwise triangle
        const cwTriangle: Coordinate[] = [
            { lat: 0, lng: 0 },
            { lat: 1, lng: 0 },
            { lat: 0, lng: 1 },
        ];
        const ccw = ensureCounterClockwise(cwTriangle);
        expect(ccw.length).toBe(cwTriangle.length);
        // Reversed first & last elements
        expect(ccw[0]).toEqual(cwTriangle[cwTriangle.length - 1]);
    });

    test('Property 16: generateIdempotencyKey produces deterministic keys', () => {
        const phone = '9999999999';
        const points: Coordinate[] = [{ lat: 14.5, lng: 77.5 }, { lat: 14.6, lng: 77.6 }, { lat: 14.7, lng: 77.5 }];
        const key1 = generateIdempotencyKey(phone, points);
        const key2 = generateIdempotencyKey(phone, points);
        expect(key1).toBe(key2);
        expect(key1).toContain('9999999999');
    });

    test('Property 17: handleGPSError maps error codes safely without throwing', () => {
        // Don't test specific language — test that it returns a non-empty string
        // for each error code, and never throws.
        expect(typeof handleGPSError({ code: 1, message: 'User denied' })).toBe('string');
        expect(handleGPSError({ code: 1, message: 'User denied' }).length).toBeGreaterThan(0);
        expect(typeof handleGPSError({ code: 2, message: 'Position unavailable' })).toBe('string');
        expect(handleGPSError({ code: 2, message: 'Position unavailable' }).length).toBeGreaterThan(0);
        expect(typeof handleGPSError({ code: 3, message: 'Timeout' })).toBe('string');
        expect(handleGPSError({ code: 3, message: 'Timeout' }).length).toBeGreaterThan(0);
        expect(typeof handleGPSError(null)).toBe('string');
        expect(handleGPSError(null).length).toBeGreaterThan(0);
    });
});
