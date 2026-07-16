import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { sendFarmerFollowup } from '@/lib/integrations/whatsapp';
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';

export async function GET(req: NextRequest) {
  try {
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const supabase = getSupabaseServerAdmin();

    // 1. Fetch detections older than 48 hours with 'pending' followup
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    const { data: pendingDetections, error: detectionError } = await supabase
      .from('disease_detections')
      .select(`
        id, 
        crop, 
        disease, 
        disease_te, 
        farmer_id, 
        created_at,
        farmers (
          id, 
          name, 
          phone, 
          language
        )
      `)
      .eq('followup_status', 'pending')
      .lt('created_at', fortyEightHoursAgo);

    if (detectionError) throw detectionError;

    if (!pendingDetections || pendingDetections.length === 0) {
      return apiSuccess({ message: "No pending followups found.", count: 0 });
    }

    const followupsGenerated = [];
    let automatedCount = 0;

    for (const detection of pendingDetections) {
      const farmer: any = detection.farmers;
      if (!farmer || !farmer.phone) continue;

      // 2. Attempt automated send (if API keys configured)
      const sent = await sendFarmerFollowup(
        farmer.phone, 
        farmer.name, 
        detection.crop, 
        farmer.language
      );
      
      if (sent) automatedCount++;

      followupsGenerated.push({
        detection_id: detection.id,
        farmer_name: farmer.name,
        phone: farmer.phone,
        sent_automated: sent
      });

      // 3. Mark as prompted
      await supabase
        .from('disease_detections')
        .update({ followup_status: 'prompted' })
        .eq('id', detection.id);
    }

    return apiSuccess({
      count: followupsGenerated.length,
      automated_sent: automatedCount,
      followups: followupsGenerated,
      timestamp: new Date().toISOString()
    });

  } catch (error: any) {
    console.error('Followup cron error:', error);
    return apiError(error.message);
  }
}
