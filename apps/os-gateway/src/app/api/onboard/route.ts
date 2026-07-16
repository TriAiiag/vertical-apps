import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { headers } from 'next/headers';

import { checkRateLimit } from "@/lib/security/rate-limit";



import { getClientIP } from "@/lib/security/ip-utils";

export async function POST(req: NextRequest) {
  try {
    const head = await headers();
    const ip = getClientIP(req);
    // 🛡️ PERSISTENT RATE LIMITER (Supabase-backed)
    // 5 attempts per 24 hours
    const isLimited = await checkRateLimit(ip, 'onboard', 5, 24 * 60 * 60 * 1000);
    if (isLimited) {
        return NextResponse.json({ error: "Sovereign limit reached. Please try again tomorrow." }, { status: 429 });
    }

    const { name, phone, language, selectedCrops, plotBoundary, experience, crop_planting_dates, auto_list_products } = await req.json();

    const { getClusterContext } = await import('@/lib/security/cluster-context');
    const { getSupabaseServerClient } = await import('@/lib/security/route-guards');

    // 🔐 AUTH LINKAGE: Resolve user from session BEFORE cluster context
    // (Patch 7: cluster must be derived from user, not from request header)
    const sessionClient = await getSupabaseServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    const userId = user?.id || null;

    // 🔒 PATCH 7: Pass userId so cluster is derived from farmers.cluster_id, not X-Cluster-ID header
    const cluster = await getClusterContext(req, userId);
    const finalClusterId = cluster.id;

    if (!phone) return NextResponse.json({ error: "Phone number required" }, { status: 400 });

    const supabaseAdmin = getSupabaseServerAdmin();

    // 🛡️ DoS FIX: Guard unbounded plotBoundary array (CPU-blocking attack vector)
    if (plotBoundary && (!Array.isArray(plotBoundary) || plotBoundary.length > 1000)) {
        return NextResponse.json({ error: "Invalid plot boundary. Maximum 1000 GPS points." }, { status: 400 });
    }

    // Calculate centroid from plotBoundary
    let centroidLat = 0;
    let centroidLng = 0;
    if (plotBoundary && plotBoundary.length > 0) {
        centroidLat = plotBoundary.reduce((sum: number, p: any) => sum + p.lat, 0) / plotBoundary.length;
        centroidLng = plotBoundary.reduce((sum: number, p: any) => sum + p.lng, 0) / plotBoundary.length;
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
    const { data, error } = await supabaseAdmin
      .from('farmers')
      .insert([
        { 
          name, 
          phone, 
          language, 
          crops: selectedCrops, 
          plot_boundary: plotBoundary, 
          experience,
          crop_planting_dates,
          auto_list_products: !!auto_list_products,
          lat: centroidLat || null,
          lng: centroidLng || null,
          cluster_id: finalClusterId,
          user_id: userId
        }
      ])
      .select('id')
      .single();

    if (error) {
        console.error("[Onboard] DB Error:", error.message);
        // 🛡️ INFO DISCLOSURE FIX: Return generic error instead of raw DB string
        return NextResponse.json({ error: "Unable to initialize sovereign presence. Please check your data." }, { status: 500 });
    }

    return NextResponse.json({ 
        success: true, 
        farmer_id: data.id,
        message: "Sovereign presence initialized." 
    });

  } catch (error: any) {
    console.error("Onboarding API Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
