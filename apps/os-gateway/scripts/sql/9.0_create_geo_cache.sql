-- ═══════════════════════════════════════════════════════════════════════
-- JAYEONE OS: Geo Cache Migration (replaces localStorage implementation)
-- FIX: Neighborhood sharing now works across devices and farmers.
-- FIX: TTL reduced from 30 days → 72 hours. Stale advice no longer served.
-- FIX: Only high-confidence results (>= 0.88) are cached.
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.geo_cache (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lat             FLOAT NOT NULL,
    lng             FLOAT NOT NULL,
    disease_name    TEXT NOT NULL,
    remedy          TEXT NOT NULL,
    confidence      FLOAT NOT NULL DEFAULT 0 CHECK (confidence >= 0.88),
    cluster_id      TEXT,
    biocontrol      JSONB,         -- beneficial insect context at time of scan
    farmer_id       UUID REFERENCES public.customers(id) ON DELETE SET NULL,
    crop_name       TEXT,
    soil_type       TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '72 hours')
);

-- Index for fast bounding-box proximity queries
CREATE INDEX IF NOT EXISTS idx_geo_cache_lat  ON public.geo_cache (lat);
CREATE INDEX IF NOT EXISTS idx_geo_cache_lng  ON public.geo_cache (lng);
CREATE INDEX IF NOT EXISTS idx_geo_cache_exp  ON public.geo_cache (expires_at);
CREATE INDEX IF NOT EXISTS idx_geo_cache_crop ON public.geo_cache (crop_name);

-- Row Level Security
ALTER TABLE public.geo_cache ENABLE ROW LEVEL SECURITY;

-- Service role writes from server-side API routes
CREATE POLICY "service_write" ON public.geo_cache
    FOR INSERT TO service_role WITH CHECK (TRUE);

CREATE POLICY "service_read" ON public.geo_cache
    FOR SELECT TO service_role USING (TRUE);

-- Anon (farmers) can read nearby cache entries (no auth needed for read)
CREATE POLICY "anon_read" ON public.geo_cache
    FOR SELECT TO anon USING (expires_at > NOW());

-- Cron job helper: delete expired rows
CREATE OR REPLACE FUNCTION public.purge_expired_geo_cache()
RETURNS void LANGUAGE sql AS $$
    DELETE FROM public.geo_cache WHERE expires_at < NOW();
$$;

-- ─── Proximity Search Function ───────────────────────────────────────────────
-- Returns cached results within `radius_km` of a GPS point.
-- Uses flat-earth approximation (accurate within 1% for distances < 50km).
CREATE OR REPLACE FUNCTION public.find_nearby_cache(
    p_lat        FLOAT,
    p_lng        FLOAT,
    radius_km    FLOAT DEFAULT 5.0,
    p_crop_name  TEXT DEFAULT NULL
)
RETURNS TABLE (
    id            UUID,
    disease_name  TEXT,
    remedy        TEXT,
    confidence    FLOAT,
    biocontrol    JSONB,
    distance_km   FLOAT,
    created_at    TIMESTAMPTZ
)
LANGUAGE plpgsql AS $$
DECLARE
    deg_per_km FLOAT := 1.0 / 111.0;
    lat_margin FLOAT := radius_km * deg_per_km;
    lng_margin FLOAT := radius_km * deg_per_km / GREATEST(cos(radians(p_lat)), 0.01);
BEGIN
    RETURN QUERY
    SELECT
        c.id,
        c.disease_name,
        c.remedy,
        c.confidence,
        c.biocontrol,
        -- Haversine approximation distance in km
        111.0 * sqrt(
            power(c.lat - p_lat, 2) +
            power((c.lng - p_lng) * cos(radians(p_lat)), 2)
        ) AS distance_km,
        c.created_at
    FROM public.geo_cache c
    WHERE
        c.expires_at > NOW()
        AND c.lat BETWEEN (p_lat - lat_margin) AND (p_lat + lat_margin)
        AND c.lng BETWEEN (p_lng - lng_margin) AND (p_lng + lng_margin)
        AND (p_crop_name IS NULL OR c.crop_name = p_crop_name)
    HAVING
        111.0 * sqrt(
            power(c.lat - p_lat, 2) +
            power((c.lng - p_lng) * cos(radians(p_lat)), 2)
        ) < radius_km
    ORDER BY distance_km ASC
    LIMIT 1;
END;
$$;

COMMENT ON TABLE public.geo_cache IS
    'Server-side neighborhood wisdom cache. Replaces localStorage. '
    'Only stores high-confidence (>= 0.88) diagnoses. '
    'TTL: 72 hours. Shared across all farmer devices in a 5km radius.';
