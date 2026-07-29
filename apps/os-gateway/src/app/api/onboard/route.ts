import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { headers } from 'next/headers';
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import { 
  validatePolygon, 
  simplifyPolygon, 
  calculateAreaAcres, 
  calculateCentroid,
  ensureCounterClockwise, 
  Coordinate 
} from '@/lib/geo/geometry-utils';

export async function POST(req: NextRequest) {
  try {
    const head = await headers();
    const ip = getClientIP(req);
    // 🛡️ PERSISTENT RATE LIMITER (Supabase-backed): 5 attempts per 24 hours
    const isLimited = await checkRateLimit(ip, 'onboard', 5, 24 * 60 * 60 * 1000);
    if (isLimited) {
        return NextResponse.json({ error: "Sovereign limit reached. Please try again tomorrow." }, { status: 429 });
    }

    const { 
      name, 
      phone, 
      language, 
      selectedCrops, 
      plotBoundary, 
      experience, 
      crop_planting_dates, 
      auto_list_products,
      idempotencyKey 
    } = await req.json();

    const { getClusterContext } = await import('@/lib/security/cluster-context');
    const { getSupabaseServerClient } = await import('@/lib/security/route-guards');

    // 🔐 AUTH LINKAGE: Resolve user from session
    const sessionClient = await getSupabaseServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    const userId = user?.id || null;

    const cluster = await getClusterContext(req, userId);
    const finalClusterId = cluster.id;

    if (!phone) return NextResponse.json({ error: "Phone number required" }, { status: 400 });

    const supabaseAdmin = getSupabaseServerAdmin();

    // 🛡️ DoS FIX: Guard unbounded plotBoundary array (CPU-blocking attack vector)
    if (plotBoundary && (!Array.isArray(plotBoundary) || plotBoundary.length > 1000)) {
        return NextResponse.json({ error: "Invalid plot boundary. Maximum 1000 GPS points." }, { status: 400 });
    }

    // 🛡️ L0 GATE: Validate & Process Plot Boundary if provided
    let processedBoundary: Coordinate[] | null = null;
    let areaAcres = 0;
    let centroidLat: number | null = null;
    let centroidLng: number | null = null;

    if (plotBoundary && Array.isArray(plotBoundary) && plotBoundary.length >= 3) {
        const { result, closedPoints } = validatePolygon(plotBoundary);
        if (!result.isValid) {
            return NextResponse.json({
                error: "Invalid plot boundary.",
                details: result.errors
            }, { status: 400 });
        }

        // Simplify via RDP (epsilon ~11m), enforce counter-clockwise winding
        const simplified = simplifyPolygon(closedPoints, 0.0001);
        processedBoundary = ensureCounterClockwise(simplified);
        areaAcres = calculateAreaAcres(processedBoundary);

        const centroid = calculateCentroid(processedBoundary);
        centroidLat = centroid.lat;
        centroidLng = centroid.lng;
    }

    // 🔐 DEDUPLICATION: Check if phone already exists
    const { data: existing, error: fetchError } = await supabaseAdmin
        .from('farmers')
        .select('id')
        .eq('phone', phone)
        .single();
    
    if (existing) {
        return NextResponse.json({ 
            success: true, 
            farmer_id: existing.id, 
            message: "Sovereign presence recognized." 
        });
    }

    // Insert into farmers table
    const { data: farmerData, error: farmerError } = await supabaseAdmin
      .from('farmers')
      .insert([
        { 
          name, 
          phone, 
          language, 
          crops: selectedCrops, 
          plot_boundary: processedBoundary || plotBoundary, 
          experience,
          crop_planting_dates,
          auto_list_products: !!auto_list_products,
          lat: centroidLat,
          lng: centroidLng,
          cluster_id: finalClusterId,
          user_id: userId
        }
      ])
      .select('id')
      .single();

    if (farmerError || !farmerData) {
        console.error("[Onboard] DB Error:", farmerError?.message);
        return NextResponse.json({ error: "Unable to initialize sovereign presence. Please check your data." }, { status: 500 });
    }

    // 🛡️ MULTI-PLOT INTEGRATION: Write to farm_plots table (migration 51.0)
    if (processedBoundary && farmerData.id) {
        const { error: plotError } = await supabaseAdmin
            .from('farm_plots')
            .insert({
                farmer_id: farmerData.id,
                nickname: `${name || 'Farmer'}'s Main Plot`,
                gps_status: 'traced',
                area_acres: Number(areaAcres.toFixed(2)),
            });

        if (plotError) {
            console.error("[Onboard] farm_plots insert warning:", plotError.message);
        }
    }

    return NextResponse.json({ 
        success: true, 
        farmer_id: farmerData.id,
        message: "Sovereign presence initialized." 
    });

  } catch (err: any) {
    console.error("[Onboard] Critical Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
