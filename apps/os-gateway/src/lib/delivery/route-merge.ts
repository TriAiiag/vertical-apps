/**
 * Pure merge function: combine a saved route with the current active orders.
 *
 * INVARIANTS (verified by hmac-roundtrip-style L1 property test):
 *   1. Output contains exactly the active order IDs (no more, no less)
 *   2. Output has no duplicates
 *   3. Saved IDs appear in their saved relative order (stable)
 *   4. New IDs (not in saved) appear at the end, in their activeOrders order
 *   5. Saved IDs that no longer exist in activeOrders are filtered out
 */
export function mergeSavedRouteWithActive(
    savedRoute: string[] | null,
    activeOrders: string[]
): string[] {
    if (!savedRoute || savedRoute.length === 0) {
        return [...activeOrders];
    }

    const activeSet = new Set(activeOrders);
    const validSaved = Array.from(new Set(savedRoute.filter(id => activeSet.has(id))));
    const savedSet = new Set(validSaved);
    const newIds = activeOrders.filter(id => !savedSet.has(id));
    return [...validSaved, ...newIds];
}
