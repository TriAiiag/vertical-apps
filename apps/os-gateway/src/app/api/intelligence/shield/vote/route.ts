import { NextRequest } from "next/server";
import { NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireAdminSession } from "@/lib/security/route-guards";

/**
 * 🗳️ PHASE 13: SHIELD VOTE (SOCIAL PROOF)
 * 
 * Allows farmers to confirm if a shared cure worked for them.
 * Once success_count hits 20, the cure becomes "GOLD_STANDARD".
 */

export async function POST(req: Request) {
    const authResult = await requireAdminSession(req as unknown as NextRequest);
    if (authResult) return authResult;

  try {
    const supabase = getSupabaseServerAdmin();
    const { shieldId, farmerId } = await req.json();

    if (!shieldId || !farmerId) {
      return NextResponse.json({ error: "Missing vote metadata." }, { status: 400 });
    }

    // 🛡️ RED TEAM FIX: Inactive shields cannot be voted on — prevents vote-elevation attack
    const { data: shield, error: shieldError } = await supabase
        .from('shield_alerts')
        .select('id, active')
        .eq('id', shieldId)
        .single();
    
    if (shieldError || !shield) {
        return NextResponse.json({ error: "Shield not found." }, { status: 404 });
    }
    if (!shield.active) {
        return NextResponse.json({ error: "Cannot vote on an unverified or inactive shield." }, { status: 403 });
    }

    // Increment success_count for this shield
    // Using an RPC call for atomic increments in Supabase
    const { data: voteData, error: voteError } = await supabase.rpc('increment_shield_success', {
      alert_id: shieldId
    });

    if (voteError) {
        // Fallback: If RPC is not defined, we perform a manual update (non-atomic fallback)
        const { data: currentShield } = await supabase.from('shield_alerts').select('success_count').eq('id', shieldId).single();
        const nextCount = (currentShield?.success_count || 0) + 1;
        
        const { error: updateError } = await supabase
            .from('shield_alerts')
            .update({ success_count: nextCount })
            .eq('id', shieldId);
        
        if (updateError) throw updateError;
    }

    return NextResponse.json({
      success: true,
      message: "Community vote recorded. Social proof strengthened."
    });

  } catch (error: any) {
    console.error("Shield Vote Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
