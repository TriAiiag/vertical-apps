import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { genAI } from '@/lib/ai/ai-clients';
import { requireAdminSession } from '@/lib/security/route-guards';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { getClientIP } from "@/lib/security/ip-utils";

export async function POST(req: NextRequest) {
  try {
    // Accept admin session OR cron-originated internal calls (rate-limited)
    const isAdmin = !(await requireAdminSession(req));
    if (!isAdmin) {
      const ip = getClientIP(req as any);
      const isLimited = await checkRateLimit(ip, 'farm_update', 30, 60 * 1000);
      if (isLimited) {
        return apiError('Rate limit exceeded.', 429);
      }
    }

    const { farmer_id, crop_name, lat, lng, current_affected_pct } = await req.json();

    const supabaseAdmin = getSupabaseServerAdmin();

    // 1. Fetch Farmer & Previous Detections (Temporal Comparison)
    const { data: farmer } = await supabaseAdmin
      .from('farmers')
      .select('name, phone, language')
      .eq('id', farmer_id)
      .single();

    const { data: lastDetection } = await supabaseAdmin
      .from('disease_detections')
      .select('affected_area_pct, created_at')
      .eq('farmer_id', farmer_id)
      .eq('crop', crop_name)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    let temporalSummary = "First scan recorded for this cycle.";
    if (lastDetection && current_affected_pct !== undefined) {
        const delta = lastDetection.affected_area_pct - current_affected_pct;
        if (delta > 0) temporalSummary = `Life-signals improving. Area affected dropped by ${delta}%.`;
        else if (delta < 0) temporalSummary = `Slight expansion in affected area (${Math.abs(delta)}%). Keep strong focus.`;
        else temporalSummary = "Stability achieved. Vitality levels holding steady.";
    }

    // 2. Weather Wisdom (Open-Meteo)
    const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,precipitation_sum&timezone=auto&forecast_days=3`);
    const weatherData = await weatherRes.json();
    const willRain = weatherData.daily?.precipitation_sum?.some((p: number) => p > 1.0);
    const isHot = weatherData.daily?.temperature_2m_max?.some((t: number) => t > 38);

    let weatherAdvice = "Clear skies for the root-healing protocol.";
    if (willRain) weatherAdvice = "Rain signals detected in 48h. Delay spray to avoid wash-off.";
    else if (isHot) weatherAdvice = "High heat peak. Apply biologicals at dusk only.";

    // 3. Harvest & Orders (Supply Planning)
    const { data: orders } = await supabaseAdmin
      .from('weekly_orders')
      .select('quantity_kg')
      .eq('crop_name', crop_name)
      .eq('status', 'pending');
    
    // WHY: strict mode requires explicit types on reduce callbacks when TS
    // cannot infer the accumulator type from the array element type.
    const totalOrderKg = (orders || []).reduce(
        (sum: number, o: { quantity_kg?: number }) => sum + (o.quantity_kg || 0),
        0
    );
    const orderSummary = totalOrderKg > 0 
        ? `${totalOrderKg}kg ordered for this crop. Harvest preparation vital.`
        : "No pending orders. Local storage buffer recommended.";

    // 4. Gemini Synthesis for Harvest Prediction & Biodiversity
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash-latest' });
    const prompt = `
        Farmer: ${farmer?.name || 'Natural Farmer'}
        Crop: ${crop_name}
        Temporal: ${temporalSummary}
        Weather: ${weatherAdvice}
        Orders: ${orderSummary}
        
        Analyze this farm state. Provide a 1-sentence prediction for days to harvest and a 1-sentence biodiversity insight.
        Respond ONLY in JSON:
        { "days_to_harvest": "X days", "biodiversity_insight": "...", "wa_summary": "..." }
    `;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    const aiData = JSON.parse(response.text().replace(/```json|```/g, '').trim());

    // 5. Generate WhatsApp Summary (wa.me)
    const message = 
        `🌿 Farm Update: ${crop_name}\n\n` +
        `📉 Health: ${temporalSummary}\n` +
        `🌤️ Weather: ${weatherAdvice}\n` +
        `⏱️ Harvest: ${aiData.days_to_harvest}\n` +
        `📦 Orders: ${orderSummary}\n` +
        `🧬 Bio-Insight: ${aiData.biodiversity_insight}`;

    const waLink = `https://wa.me/91${farmer?.phone}?text=${encodeURIComponent(message)}`;

    return apiSuccess({
      summary: message,
      wa_link: waLink,
      ai_meta: aiData
    });

  } catch (err: any) {
    console.error("Farm Update Error:", err);
    return apiError(err.message);
  }
}
