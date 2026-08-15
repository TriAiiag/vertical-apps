/**
 * L1 Property Test — Delivery Route Merge Invariants (v9 #2 graduation)
 *
 * Tests mergeSavedRouteWithActive — the pure function that combines a
 * localStorage-saved route (from a previous session) with the current
 * active orders (which may have changed: new orders added, old orders
 * cancelled or completed).
 *
 * 5 INVARIANTS (each is a separate property test):
 *   1. Output is a permutation of activeOrders (same multiset of IDs)
 *   2. Output has no duplicates
 *   3. Saved IDs appear in their saved relative order
 *   4. New IDs (not in saved) appear at the end, in activeOrders order
 *   5. Saved IDs that no longer exist in activeOrders are filtered out
 *
 * Why property test (not unit test):
 *   The merge logic looks trivial but has subtle edge cases:
 *     - saved contains duplicates
 *     - saved contains IDs not in active
 *     - active contains duplicates (shouldn't happen, but defensive)
 *     - saved is empty array vs null
 *     - active is empty
 *   Property testing with fast-check exercises all of these across 100+ runs.
 *
 * Tier: L1 (property-based, deterministic, blocking).
 */

import { describe, expect, test } from '@jest/globals';
import fc from 'fast-check';
import { mergeSavedRouteWithActive } from '@/lib/delivery/route-merge';

describe('L1 Property: Delivery Route Merge Invariants (v9 #2 graduation)', () => {

    test('Property 1: Output is a permutation of activeOrders (same multiset of IDs)', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
                fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
                async (savedRoute, activeOrders) => {
                    const result = mergeSavedRouteWithActive(savedRoute, activeOrders);

                    // Multiset equality: same elements, same counts (order may differ)
                    const resultSorted = [...result].sort();
                    const activeSorted = [...activeOrders].sort();
                    expect(resultSorted).toEqual(activeSorted);
                }
            ),
            { numRuns: 100, endOnFailure: true }
        );
    });

    test('Property 2: Output has no duplicates', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
                fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
                async (savedRoute, activeOrders) => {
                    const result = mergeSavedRouteWithActive(savedRoute, activeOrders);

                    // Note: this property only holds if activeOrders itself has no
                    // duplicates. We dedupe activeOrders first for this test.
                    const uniqueActive = [...new Set(activeOrders)];
                    const result2 = mergeSavedRouteWithActive(savedRoute, uniqueActive);

                    const resultSet = new Set(result2);
                    expect(resultSet.size).toBe(result2.length);
                }
            ),
            { numRuns: 100, endOnFailure: true }
        );
    });

    test('Property 3: Saved IDs appear in their saved relative order (stable)', async () => {
        await fc.assert(
            fc.asyncProperty(
                // savedRoute: a permutation of some IDs (may include IDs not in active)
                fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
                // activeOrders: a set of IDs (no dups, since Set)
                fc.uniqueArray(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
                async (savedRoute, activeOrders) => {
                    const result = mergeSavedRouteWithActive(savedRoute, activeOrders);

                    // Extract the saved IDs that ARE in active, in their saved order
                    const activeSet = new Set(activeOrders);
                    const savedInActive = savedRoute.filter(id => activeSet.has(id));

                    // Find these same IDs in the result, in result order
                    const inResult = result.filter(id => savedInActive.includes(id));

                    // They must appear in the SAME relative order as savedInActive
                    expect(inResult).toEqual(savedInActive);
                }
            ),
            { numRuns: 100, endOnFailure: true }
        );
    });

    test('Property 4: New IDs (not in saved) appear at the end, in activeOrders order', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.uniqueArray(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 10 }),
                fc.uniqueArray(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 10 }),
                async (savedRoute, activeOrders) => {
                    const result = mergeSavedRouteWithActive(savedRoute, activeOrders);

                    // New IDs = activeOrders not in savedRoute
                    const savedSet = new Set(savedRoute);
                    const newIds = activeOrders.filter(id => !savedSet.has(id));

                    // The last newIds.length elements of result should equal newIds
                    // (in activeOrders order)
                    const tail = result.slice(result.length - newIds.length);
                    expect(tail).toEqual(newIds);
                }
            ),
            { numRuns: 100, endOnFailure: true }
        );
    });

    test('Property 5: Saved IDs that no longer exist in activeOrders are filtered out', async () => {
        await fc.assert(
            fc.asyncProperty(
                // savedRoute contains IDs, some of which may not be in activeOrders
                fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
                fc.uniqueArray(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
                async (savedRoute, activeOrders) => {
                    const result = mergeSavedRouteWithActive(savedRoute, activeOrders);

                    // Every ID in result must be in activeOrders
                    const activeSet = new Set(activeOrders);
                    for (const id of result) {
                        expect(activeSet.has(id)).toBe(true);
                    }
                }
            ),
            { numRuns: 100, endOnFailure: true }
        );
    });

    test('Edge case: null savedRoute returns activeOrders as-is', () => {
        const active = ['a', 'b', 'c'];
        const result = mergeSavedRouteWithActive(null, active);
        expect(result).toEqual(active);
    });

    test('Edge case: empty savedRoute returns activeOrders as-is', () => {
        const active = ['a', 'b', 'c'];
        const result = mergeSavedRouteWithActive([], active);
        expect(result).toEqual(active);
    });

    test('Edge case: empty activeOrders returns empty array', () => {
        const result1 = mergeSavedRouteWithActive(['a', 'b'], []);
        expect(result1).toEqual([]);
        const result2 = mergeSavedRouteWithActive(null, []);
        expect(result2).toEqual([]);
    });

    test('Edge case: saved route is exact reverse of active (full reorder)', () => {
        const active = ['a', 'b', 'c', 'd'];
        const saved = ['d', 'c', 'b', 'a'];
        const result = mergeSavedRouteWithActive(saved, active);
        expect(result).toEqual(['d', 'c', 'b', 'a']);
    });

    test('Edge case: saved route has IDs not in active (cancelled orders)', () => {
        const active = ['a', 'b', 'c'];
        const saved = ['c', 'X', 'a', 'Y', 'b']; // X and Y are cancelled
        const result = mergeSavedRouteWithActive(saved, active);
        // Saved order for active IDs: c, a, b. No new IDs.
        expect(result).toEqual(['c', 'a', 'b']);
    });

    test('Edge case: new orders placed after route was saved (appended at end)', () => {
        const active = ['a', 'b', 'c', 'd', 'e']; // d and e are new
        const saved = ['c', 'a', 'b']; // saved before d, e existed
        const result = mergeSavedRouteWithActive(saved, active);
        // Saved order: c, a, b. New: d, e (in activeOrders order).
        expect(result).toEqual(['c', 'a', 'b', 'd', 'e']);
    });
});
