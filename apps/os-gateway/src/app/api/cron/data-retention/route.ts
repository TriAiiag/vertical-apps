import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import * as Sentry from "@sentry/nextjs";
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';

export async function GET(req: NextRequest) {
  try {
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const supabase = getSupabaseServerAdmin();
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - 180); // 180-day crop seasonal lifecycle limit

    console.warn(`[DPDP Cron] Starting data minimization purge for records older than: ${cutoffDate.toISOString()}`);

    // 1. Fetch old advisory logs with image attachments
    const { data: oldLogs, error: fetchError } = await supabase
      .from("advisory_logs")
      .select("id, farmer_id, crop_name, created_at, recovery_timeline")
      .lt("created_at", cutoffDate.toISOString());

    if (fetchError) throw fetchError;

    let purgedCount = 0;

    // 2. Loop and purge sensitive media attachments (DPDP Purpose Limitation)
    for (const log of (oldLogs || [])) {
      // Parse recovery_timeline or check for any custom attachments
      let timeline = typeof log.recovery_timeline === "string" 
        ? JSON.parse(log.recovery_timeline) 
        : log.recovery_timeline;

      let modified = false;

      // Clean images/voice notes from the action timeline if they exist
      if (timeline && Array.isArray(timeline)) {
        timeline = timeline.map((step: any) => {
          if (step.image_url) {
            console.warn(`[DPDP Cron] Deleting image reference from log ${log.id}: ${step.image_url}`);
            delete step.image_url;
            modified = true;
          }
          if (step.voice_note_url) {
            console.warn(`[DPDP Cron] Deleting voice note reference from log ${log.id}`);
            delete step.voice_note_url;
            modified = true;
          }
          return step;
        });
      }

      if (modified) {
        // Update database log with cleaned timeline
        const { error: updateError } = await supabase
          .from("advisory_logs")
          .update({ 
            recovery_timeline: timeline,
            health_trend: "PURGED_DPDP_COMPLIANCE"
          })
          .eq("id", log.id);

        if (updateError) {
          Sentry.captureException(updateError);
          console.error(`[DPDP Cron] Failed to update log ${log.id}:`, updateError);
        } else {
          purgedCount++;
        }
      }
    }

    // 3. Log success to Sentry
    Sentry.captureMessage(
      `[DPDP Data Retention] Purged ${purgedCount} seasonal crop attachments successfully.`,
      "info"
    );

    return apiSuccess({
      cutoff_date: cutoffDate.toISOString(),
      scanned_logs: oldLogs?.length || 0,
      purged_media_references: purgedCount,
      timestamp: new Date().toISOString()
    });

  } catch (err: any) {
    Sentry.captureException(err);
    console.error("[DPDP Cron] Data retention cron failed:", err);
    return apiError(err.message);
  }
}
