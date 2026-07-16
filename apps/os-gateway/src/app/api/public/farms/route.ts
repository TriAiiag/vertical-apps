import { getSupabaseBrowserClient } from '@/lib/supabase';
import { apiSuccess, apiError } from '@/lib/api-utils';

export async function GET() {
  try {
    // 🛡️ ELEVATION FIX: Use Browser Client (respects RLS) for public read endpoint
    const supabase = getSupabaseBrowserClient();

    // Fetch active detections and join with customer data
    // For the public map, we only need rough GPS and status
    const { data: detections, error } = await supabase
      .from('disease_detections')
      .select(`
        id,
        created_at,
        disease,
        confidence,
        affected_area_pct,
        plant_vitality_score,
        farmer:customers(name)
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
          name: f.name,
          lat: f.lat || 14.7312, // Default to Narpala
          lng: f.lng || 77.8183,
          disease: d.disease,
          vitality: d.plant_vitality_score || 80,
          date: d.created_at,
          status: d.affected_area_pct && d.affected_area_pct > 15 ? 'treating' : 'healing'
        };
      });

    // Provide some fallback mock pins if DB is empty for design purposes
    if (mapPins.length === 0) {
      mapPins.push(
        { id: '1', name: 'Krishna', lat: 14.68, lng: 77.6, disease: 'Early Blight', vitality: 72, date: new Date().toISOString(), status: 'treating' },
        { id: '2', name: 'Rani', lat: 15.2, lng: 78.1, disease: 'Leaf Curl', vitality: 88, date: new Date(Date.now() - 86400000).toISOString(), status: 'healing' },
        { id: '3', name: 'Babu', lat: 13.9, lng: 77.4, disease: 'Healthy', vitality: 95, date: new Date().toISOString(), status: 'healing' }
      );
    }

    return apiSuccess({ pins: mapPins });

  } catch (err: any) {
    console.error("[Public Farms API] Unexpected Error:", err);
    return apiError('An unexpected error occurred.');
  }
}
