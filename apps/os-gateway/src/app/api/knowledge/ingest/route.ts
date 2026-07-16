import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { parseAndValidateJson, z } from "@/lib/security/validation";
import { apiSuccess, apiError } from '@/lib/api-utils';

const knowledgeIngestSchema = z.object({
  topic: z.string().min(3).max(200),
  raw_text: z.string().min(10).max(50000),
  source_type: z.string().min(2).max(60),
  source_name: z.string().max(200).optional(),
  language: z.string().max(20).optional(),
  crop: z.string().max(100).optional(),
  climate_zone: z.string().max(100).optional(),
  submitted_by: z.string().max(100).optional(),
  status: z.string().max(50).optional(),
  trust_score: z.number().min(0).max(100).optional(),
  elder_votes: z.object({
    approve: z.number().int().min(0).optional(),
    flag: z.number().int().min(0).optional(),
  }).optional(),
  layers: z.unknown().optional(),
  climate_signature: z.unknown().optional(),
  soil_type: z.string().max(100).optional().nullable(),
  soil_ph: z.number().optional().nullable(),
  affected_area_pct: z.number().optional().nullable(),
  plant_vitality_score: z.number().optional().nullable(),
  model_used: z.string().max(100).optional().nullable(),
  confidence: z.number().optional().nullable(),
  molecular_score: z.number().optional().nullable(),
  secondary_issues: z.unknown().optional().nullable(),
  harvest_impact: z.unknown().optional().nullable(),
  temporal_comparison: z.unknown().optional().nullable(),
  supply_planning: z.unknown().optional().nullable(),
  biodiversity_score: z.number().optional().nullable(),
}).strict();

export async function POST(req: NextRequest) {
  try {
    const unauthorized = await requireAdminSession(req);
    if (unauthorized) return unauthorized;

    const validation = await parseAndValidateJson(req, knowledgeIngestSchema);
    if ("response" in validation) return validation.response;
    const body = validation.data;

    // Initialize Supabase admin client to bypass RLS for server-side inserts
    // and guarantee the OS stores KB data regardless of session state.
    const supabaseAdmin = getSupabaseServerAdmin();

    const dbPayload = {
      // Not inserting ID to let Postgres gen_random_uuid handle it
      topic: body.topic.trim(),
      raw_text: body.raw_text.trim(),
      source_type: body.source_type.trim(),
      source_name: body.source_name,
      language: body.language || "en",
      crop: body.crop,
      climate_zone: body.climate_zone,
      submitted_by: body.submitted_by,
      status: body.status,
      trust_score: body.trust_score,
      elder_approve: body.elder_votes?.approve || 0,
      elder_flag: body.elder_votes?.flag || 0,
      layers: body.layers,
      
      // PHASE 3.3 Expanded Telemetry for Knowledge Base
      climate_signature: body.climate_signature || null,
      soil_type: body.soil_type || null,
      soil_ph: body.soil_ph || null,
      affected_area_pct: body.affected_area_pct || null,
      plant_vitality_score: body.plant_vitality_score || null,
      model_used: body.model_used || null,
      confidence: body.confidence || null,
      molecular_score: body.molecular_score || null,
      secondary_issues: body.secondary_issues || null,
      harvest_impact: body.harvest_impact || null,
      temporal_comparison: body.temporal_comparison || null,
      supply_planning: body.supply_planning || null,
      biodiversity_score: body.biodiversity_score || null,
    };

    const { data, error } = await supabaseAdmin
      .from('knowledge_vault')
      .insert([dbPayload])
      .select('id')
      .single();

    if (error) {
      console.error("Supabase insert error [KB]:", error);
      return apiError(error.message);
    }

    return apiSuccess({ id: data.id });
  } catch (err: any) {
    console.error("Error inserting into knowledge_vault:", err);
    return apiError(err.message);
  }
}
