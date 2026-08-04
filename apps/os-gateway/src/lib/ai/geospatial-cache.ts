"use client";

/**
 * GEOSPATIAL CACHE — v2 (Server-Side)
 *
 * FIX: Replaced localStorage with Supabase via /api/geo-cache.
 *      Neighborhood sharing now actually works — farmers in the same
 *      village share diagnoses across all devices.
 *
 * FIX: TTL is now 72 hours (was 30 days). Stale disease advice
 *      can cause real crop loss — we never serve data older than 3 days.
 *
 * FIX: Confidence gate enforced both here and at DB level.
 *      Only results with confidence >= 0.88 enter the cache.
 */

export interface GeoCachedResult {
    disease_name: string;
    remedy:       string;
    confidence:   number;
    distance_km:  number;
    biocontrol?:  BiocontrolContext | null;
    cached_at?:   string;
}

export interface BiocontrolContext {
    beneficials_detected: boolean;
    families_present:     string[];
    occurrence_count:     number;
    override_signal:      boolean;
}

// ─── Read ──────────────────────────────────────────────────────────────────────
/**
 * Checks the shared server-side cache for a nearby diagnosis.
 * Returns null if window is undefined (SSR) or nothing found within 5km or if cache is unavailable.
 */
export async function getGeoCachedResult(
    lat:      number,
    lng:      number,
    cropName?: string
): Promise<GeoCachedResult | null> {
    if (typeof window === 'undefined') return null;
    try {
        const params = new URLSearchParams({
            lat: lat.toString(),
            lng: lng.toString(),
            ...(cropName ? { crop: cropName } : {})
        });

        const res = await fetch(`/api/geo-cache?${params}`, {
            // Short timeout — cache miss is fine, we just proceed to live inference
            signal: AbortSignal.timeout(3000)
        });

        if (!res.ok) return null;

        const data = await res.json();

        if (!data.hit) return null;

        return {
            disease_name: data.disease_name,
            remedy:       data.remedy,
            confidence:   data.confidence,
            distance_km:  data.distance_km,
            biocontrol:   data.biocontrol || null,
            cached_at:    data.cached_at
        };

    } catch {
        // Network error, timeout, parse error — all treated as cache miss
        // Never throw: a cache failure must not interrupt diagnosis
        return null;
    }
}

// ─── Write ─────────────────────────────────────────────────────────────────────
export interface GeoCacheSavePayload {
    lat:          number;
    lng:          number;
    disease_name: string;
    remedy:       string;
    confidence:   number;
    farmer_id?:   string;
    crop_name?:   string;
    soil_type?:   string;
    biocontrol?:  BiocontrolContext | null;
}

import { ARBITER_THRESHOLDS } from '@/lib/config/arbiter-thresholds';

/**
 * Saves a high-confidence diagnosis to the shared neighborhood cache.
 * Fire-and-forget — never awaited in the critical diagnosis path.
 *
 * Gate: confidence < threshold → silently skipped (not an error).
 */
export function saveToGeoCache(payload: GeoCacheSavePayload): void {
    if (typeof window === 'undefined') return;
    // Gate here too — defensive, DB also enforces this
    if (payload.confidence < ARBITER_THRESHOLDS.GEOCACHE_MIN_CONFIDENCE) return;

    fetch('/api/geo-cache', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(payload)
    }).catch(() => {
        // Cache write failure is non-fatal — log and continue
        console.warn('[GeoCache] Save failed — diagnosis continues unaffected');
    });
}
