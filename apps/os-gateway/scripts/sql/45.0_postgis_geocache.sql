-- 45.0_postgis_geocache.sql
-- Enables PostGIS and migrates geo_cache lat/lng to native Geometry for spatial queries

CREATE EXTENSION IF NOT EXISTS postgis;

-- Add native geometry column to geo_cache
ALTER TABLE geo_cache ADD COLUMN IF NOT EXISTS 
  geom GEOMETRY(Point, 4326);

-- Populate from existing lat/lng
UPDATE geo_cache 
SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
WHERE geom IS NULL AND lat IS NOT NULL AND lng IS NOT NULL;

-- GiST spatial index — O(log N) vs O(N) for radius queries
CREATE INDEX IF NOT EXISTS idx_geocache_geom 
  ON geo_cache USING GIST(geom);

-- Replace find_nearby_cache RPC to use ST_DWithin
CREATE OR REPLACE FUNCTION find_nearby_cache(
  p_lat FLOAT, p_lng FLOAT, p_radius_km FLOAT DEFAULT 5.0
)
RETURNS SETOF geo_cache
LANGUAGE sql STABLE AS $$
  SELECT * FROM geo_cache
  WHERE ST_DWithin(
    geom,
    ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
    p_radius_km * 1000  -- convert km to metres
  )
  AND confidence >= 0.88
  AND created_at > NOW() - INTERVAL '72 hours'
  ORDER BY ST_Distance(geom, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography)
  LIMIT 1;
$$;
