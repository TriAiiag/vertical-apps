# GPS Feature Roadmap (Deferred Items)

> **Created:** 2026-07-28
> **Source:** External AI review of GPS/boundary/plot code
> **Status:** Deferred — not needed for vegetable delivery launch, but tracked for Phase 3+

## What we built NOW (from the review)

| Item | File | Status |
|---|---|---|
| Geometry utility library (RDP, validation, area, centroid) | `src/lib/geo/geometry-utils.ts` | ✅ Built + L1 property tested (13 tests) |
| Wake Lock on GoLiveScreen | `GoLiveScreen.tsx` | ✅ Built (acquire + release) |

## What we DEFERRED (tracked for Phase 3+)

### 1. PostGIS Geometry Column Migration
- **What:** Convert boundary JSON to PostGIS GEOMETRY(Polygon, 4326)
- **Why defer:** DB migration with downtime risk. Not needed until 1000+ plots.
- **When:** Phase 3+ (farmer-facing plot registration)

### 2. EXIF GPS Extraction
- **What:** Extract GPS from photo EXIF metadata → verify photo was taken on-farm
- **Why defer:** New dependency, complex edge cases
- **When:** Phase 3+ (insurance/loan verification)

### 3. Perimeter Walk UI
- **What:** watchPosition + speed-gate + RDP simplification
- **Why defer:** Multi-day feature. Brother doesn't walk farm perimeters.
- **When:** Phase 3+ (farmer-facing plot registration)

### 4. Photo Verification API Route
- **What:** /api/verify-photo — check photo GPS against plot boundary
- **Why defer:** Depends on items 1 + 2
- **When:** Phase 3+ (insurance/loan features)

## What we already have (don't rebuild)

- `farm_plots` table (migration 51.0) with RLS
- `fence-walker.ts` (point-in-polygon, ray-casting)
- `digital-notary.ts` (HMAC-signed GPS, tamper-proof)
- PostGIS geo-cache (migration 45.0)
- GPS capture in GoLiveScreen (`@capacitor/geolocation`)
- `geometry-utils.ts` (RDP, validation, area, centroid, haversine) ← built now
- Wake Lock ← built now
