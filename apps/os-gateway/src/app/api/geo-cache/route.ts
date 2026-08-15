import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { checkRateLimit } from '@/lib/security/rate-limit';

// ─── GET /api/geo-cache?lat=14.6&lng=77.8&crop=Cotton ────────────────────────
// Returns the nearest cached diagnosis within 5km, if not expired.
export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    const lat   = parseFloat(searchParams.get('lat')  || '');
    const lng   = parseFloat(searchParams.get('lng')  || '');
    const crop  = searchParams.get('crop') || null;

    if (isNaN(lat) || isNaN(lng)) {
        return NextResponse.json({ error: 'lat and lng are required' }, { status: 400 });
    }

    try {
        const supabase = getSupabaseServerAdmin();

        const { data, error } = await supabase.rpc('find_nearby_cache', {
            p_lat: lat,
            p_lng: lng,
            radius_km: 5.0,
            p_crop_name: crop
        });

        if (error) throw error;

        if (!data || data.length === 0) {
            return NextResponse.json({ hit: false });
        }

        const entry = data[0];
        return NextResponse.json({
            hit: true,
            disease_name:  entry.disease_name,
            remedy:        entry.remedy,
            confidence:    entry.confidence,
            biocontrol:    entry.biocontrol,
            distance_km:   Math.round(entry.distance_km * 10) / 10,
            cached_at:     entry.created_at
        });

    } catch (err) {
        console.error('[GeoCache GET]', err);
        // Fail gracefully — never block a diagnosis because of cache error
        return NextResponse.json({ hit: false });
    }
}

// ─── POST /api/geo-cache ──────────────────────────────────────────────────────
// Saves a new diagnosis to the shared neighborhood cache.
// Only accepts confidence >= 0.88 (enforced at DB level too via CHECK constraint).
import { getClientIP } from "@/lib/security/ip-utils";
import { requireFarmerSession } from "@/lib/security/route-guards";

export async function POST(req: NextRequest) {
    const authResult = await requireFarmerSession(req);
    if (authResult) return authResult;

    try {
        const ip = getClientIP(req);
        const isLimited = await checkRateLimit(ip, 'geo_cache_write', 30, 60 * 1000);
        if (isLimited) {
            return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
        }

        const body = await req.json();

        const {
            lat, lng, disease_name, remedy,
            confidence, farmer_id, crop_name,
            soil_type, biocontrol
        } = body;

        // Guard: never cache low-confidence or offline results
        if (!lat || !lng || !disease_name || !remedy) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
        }

        if (typeof confidence !== 'number' || confidence < 0.88) {
            return NextResponse.json({
                saved: false,
                reason: `Confidence ${confidence} below 0.88 threshold — not cached`
            });
        }

        const supabase = getSupabaseServerAdmin();

        const { error } = await supabase
            .from('geo_cache')
            .insert({
                lat,
                lng,
                disease_name,
                remedy,
                confidence,
                farmer_id:  farmer_id || null,
                crop_name:  crop_name || null,
                soil_type:  soil_type || null,
                biocontrol: biocontrol || null,
                // expires_at defaults to NOW() + 72h via DB default
            });

        if (error) throw error;

        return NextResponse.json({ saved: true });

    } catch (err) {
        console.error('[GeoCache POST]', err);
        // Fail silently — a cache write failure must never crash a diagnosis
        return NextResponse.json({ saved: false, reason: 'Cache write failed' });
    }
}
