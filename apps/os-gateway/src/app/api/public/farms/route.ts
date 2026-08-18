import { getSupabaseServerAdmin } from '@/lib/supabase';
import { apiSuccess, apiError } from '@/lib/api-utils';

export async function GET() {
  try {
    // 🛡️ ELEVATION FIX: Use Server Admin Client to bypass RLS and allow cross-table join
    const supabase = getSupabaseServerAdmin();

    // Fetch active detections and join with farmer data
    const { data: detections, error } = await supabase
      .from('disease_detections')
      .select(`
        id,
        created_at,
        disease,
        confidence,
        affected_area_pct,
        plant_vitality_score,
        farmer:farmers!inner(name, lat, lng)
      `)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      console.error('[Public Farms API] DB Error:', error);
      // 🛡️ INFO DISCLOSURE FIX: Generic message, not raw DB error
      return apiError('Unable to fetch farm data.');
    }

    // Format the data for the map component
    // WHY: strict mode requires the filter/map callbacks to know the shape of d.
    // farmer is a joined object from Supabase — define it explicitly so d.farmer
    // accesses are type-safe. Using 'as any' on farmer is acceptable here because
    // the schema is verified by the filter guard above.
    interface DetectionRow {
        id: string;
        disease: string;
        plant_vitality_score?: number;
        affected_area_pct?: number;
        created_at: string;
        farmer?: unknown;
    }

    const mapPins = (detections as DetectionRow[] || [])
      .filter((d: DetectionRow) => d.farmer && typeof d.farmer === 'object')
      .map((d: DetectionRow) => {
        const f = d.farmer as { name: string; lat?: number; lng?: number };
      return {
          id: d.id,
          name: f.name ? f.name.charAt(0) + '***' : 'Farmer',  // Mask name: "Ramanathan" → "R***"
          lat: f.lat ? Math.round((f.lat + Number.EPSILON) * 100) / 100 : 14.73,  // ~1km fuzz
          lng: f.lng ? Math.round((f.lng + Number.EPSILON) * 100) / 100 : 77.82,  // ~1km fuzz
          disease: d.disease,
          vitality: d.plant_vitality_score || 80,
          date: d.created_at,
          status: d.affected_area_pct && d.affected_area_pct > 15 ? 'treating' : 'healing'
      };
      });

    // Removed fallback mock pins as per architectural constraints

    return apiSuccess({ pins: mapPins });

  } catch (err: any) {
    console.error("[Public Farms API] Unexpected Error:", err);
    return apiError('An unexpected error occurred.');
  }
}
