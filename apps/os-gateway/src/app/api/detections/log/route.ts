import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';

export async function POST(req: NextRequest) {
  try {
    const unauthorized = await requireAdminSession(req);
    if (unauthorized) return unauthorized;

    const body = await req.json();

    const supabaseAdmin = getSupabaseServerAdmin();

    const dbPayload = {
      farmer_id: body.farmer_id || null,
      crop: body.crop || "Unknown",
      disease: body.disease,
      disease_te: body.disease_te || null,
      confidence: Math.round(body.confidence),
      remedy: body.remedy,
      model_used: body.model_used,
      escalate: body.escalate || false,
      source_text: body.source_text || null,
      reasoning: body.reasoning || null,
      image_url: body.image_url || null,
      
      // Grounded Telemetry Fields
      lat: body.lat || null,
      lng: body.lng || null,
      image_urls: body.image_urls || [],
      video_url: body.video_url || null,
      affected_area_pct: body.affected_area_pct || null,
      plant_vitality_score: body.plant_vitality_score || null,
      climate_signature: body.climate_signature || null,
      molecular_score: body.molecular_score || null
    };

    const { data, error } = await supabaseAdmin
      .from('disease_detections')
      .insert([dbPayload])
      .select('id')
      .single();

    if (error) {
      console.error("Supabase insert error [Detections]:", error);
      return apiError(error.message);
    }

    return apiSuccess({ id: data.id });
  } catch (err: any) {
    console.error("Error inserting into disease_detections:", err);
    return apiError(err.message);
  }
}
