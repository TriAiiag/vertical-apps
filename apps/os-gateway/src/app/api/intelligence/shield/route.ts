import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { getSupabaseServerClient } from '@/lib/security/route-guards';
import { multiSigAuth } from '@/lib/ai/sov-stack/multi-sig-auth';
import { headers } from 'next/headers';
import { getClientIP } from "@/lib/security/ip-utils";
import { requireAdminSession } from "@/lib/security/route-guards";

/**
 * 🛡️ PHASE 13/14: THE SOVEREIGN SHIELD (P2P Alerts & Voice Security)
 */

export async function POST(req: NextRequest) {
    const authResult = await requireAdminSession(req as unknown as NextRequest);
    if (authResult) return authResult;

  try {
    const supabase = getSupabaseServerAdmin();
    const body = await req.json();
    const ip = getClientIP(req);
    
    const { 
      farmerId, 
      zoneId, 
      diseaseLabel, 
      cureText, 
      verificationScore, 
      radiusKm,
      voiceAuthData 
    } = body;

    // 🔐 AUTH GUARD: Verify farmer exists
    const { data: farmer, error: farmerError } = await supabase
        .from('farmers')
        .select('id')
        .eq('id', farmerId)
        .single();

    if (farmerError || !farmer) {
        return NextResponse.json({ error: "Unauthorized farmer identity." }, { status: 401 });
    }

    // 🔐 ENHANCED SECURITY (Multi-Sig)
    if ((radiusKm || 10) > 5) {
        if (!voiceAuthData || !Array.isArray(voiceAuthData)) {
            return NextResponse.json({ error: "High-radius broadcast requires Dual-Vocal Authorization." }, { status: 403 });
        }
        const isAuthorized = await multiSigAuth.verifyDualSignatures(new Float32Array(voiceAuthData));
        if (!isAuthorized) {
            return NextResponse.json({ error: "Multi-Sig Voice Verification Failed." }, { status: 401 });
        }
    }

    if (!farmerId || !diseaseLabel || !cureText) {
      return NextResponse.json({ error: "Missing shield metadata." }, { status: 400 });
    }

    // 🛡️ TAMPERING FIX: Sanitize cureText (Strip HTML tags)
    const sanitizedCure = cureText.replace(/<[^>]*>?/gm, '').substring(0, 500);

    // 🔐 SPOOF-PROOF VERIFICATION
    const { data: latestDecision } = await supabase
        .from('arbiter_decisions')
        .select('confidence')
        .eq('farmer_id', farmerId)
        .eq('disease', diseaseLabel)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

    const actualConfidence = (latestDecision?.confidence ?? 0) / 100;
    const MIN_VERIFICATION_SCORE = 0.95;
    const isActive = actualConfidence >= MIN_VERIFICATION_SCORE;

    const { data, error } = await supabase
      .from('shield_alerts')
      .insert({
        origin_zone_id: zoneId,
        discovery_farmer_id: farmerId,
        disease_label: diseaseLabel,
        verified_cure_text: sanitizedCure, // Using sanitized version
        ai_verification_score: actualConfidence,
        broadcast_radius_km: radiusKm || 10,
        active: isActive,
        request_ip: ip // 🛡️ REPUDIATION FIX
      })
      .select()
      .single();

    if (error) {
      console.error("[Shield] DB Error:", error);
      return NextResponse.json({ error: "Failed to broadcast shield." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      shieldId: data.id,
      message: isActive ? "Sovereign Shield BROADCAST active." : "Shield staged but pending higher AI verification."
    });

  } catch (error: any) {
    console.error("Shield Broadcast Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * LIST active shields — Using Browser Client to enforce RLS
 */
export async function GET(req: Request) {
    const authResult = await requireAdminSession(req as unknown as NextRequest);
    if (authResult) return authResult;

  try {
    // 🛡️ ELEVATION FIX: Use Server Client (respects RLS based on cookies) instead of Admin
    const supabase = await getSupabaseServerClient();
    const { searchParams } = new URL(req.url);
    const zoneId = searchParams.get('zoneId');

    let query = supabase
      .from('shield_alerts')
      .select('id, origin_zone_id, discovery_farmer_id, disease_label, verified_cure_text, ai_verification_score, broadcast_radius_km, active, created_at')
      .eq('active', true);

    if (zoneId) {
      query = query.eq('origin_zone_id', zoneId);
    }

    const { data, error } = await query.order('created_at', { ascending: false });

    if (error) {
        console.error("[Shield GET] DB Error:", error);
        return NextResponse.json({ error: "Failed to fetch shields." }, { status: 500 });
    }

    // 🛡️ SOCIAL PROOF LOGIC (Rule of 20)
    const enhancedShields = (data || []).map((shield: any) => ({
      ...shield,
      isGoldStandard: (shield.success_count || 0) >= 20,
      recommendationLevel: (shield.success_count || 0) >= 20 ? 'HIGH (COMMUNITY_VERIFIED)' : 'MEDIUM (AI_VERIFIED)',
    }));

    return NextResponse.json({
      success: true,
      shields: enhancedShields,
      count: enhancedShields.length
    });

  } catch (error: any) {
    console.error("Shield GET Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
