import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { genAI } from "@/lib/ai/ai-clients";

// S4-C: Farmer Media Moderation Route
// This route can be called by a cron job or admin panel to process unmoderated media.

export const dynamic = "force-dynamic";

export const POST = withErrorMonitoring(async (req: NextRequest) => {
  try {
    const unauthorized = await requireAdminSession(req);
    if (unauthorized) return unauthorized;

    const supabase = getSupabaseServerAdmin();

    // Fetch up to 10 pending harvest logs
    const { data: pendingLogs, error: fetchError } = await supabase
      .from("harvest_logs")
      .select("id, image_url")
      .eq("moderation_status", "PENDING")
      .limit(10);

    if (fetchError) throw fetchError;
    if (!pendingLogs || pendingLogs.length === 0) {
      return apiSuccess({ message: "No pending media to moderate.", processed: 0 });
    }

    const processedIds: string[] = [];
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    for (const log of pendingLogs) {
      try {
        if (!log.image_url) {
            await supabase.from("harvest_logs").update({ moderation_status: "REJECTED", moderation_notes: "No image URL provided" }).eq("id", log.id);
            continue;
        }

        // Fetch image buffer (internal fetch)
        const imageRes = await fetch(log.image_url);
        if (!imageRes.ok) throw new Error("Failed to fetch image from URL");
        
        const arrayBuffer = await imageRes.arrayBuffer();
        const base64Data = Buffer.from(arrayBuffer).toString("base64");

        const prompt = "You are a content moderation AI. Analyze this image and respond with exactly 'APPROVED' or 'REJECTED'. Reject any image that contains inappropriate content, violence, nudity, or is completely unrelated to agriculture/farming.";
        
        const result = await model.generateContent([
          prompt,
          {
            inlineData: {
              data: base64Data,
              mimeType: "image/jpeg"
            }
          }
        ]);

        const responseText = result.response.text().trim().toUpperCase();
        const status = responseText.includes("APPROVED") ? "APPROVED" : "REJECTED";
        const notes = status === "REJECTED" ? "Auto-rejected by Gemini Vision." : "Auto-approved by Gemini Vision.";

        await supabase
          .from("harvest_logs")
          .update({ moderation_status: status, moderation_notes: notes })
          .eq("id", log.id);

        processedIds.push(log.id);
      } catch (err) {
        console.error(`Failed to moderate log ${log.id}:`, err);
        // We do not fail the whole batch if one image fails
      }
    }

    return apiSuccess({
      message: `Moderation complete. Processed ${processedIds.length} items.`,
      processed: processedIds.length,
    });
  } catch (err: unknown) {
    console.error("[moderate-media] Error:", err);
    return apiError("Internal server error processing media moderation.", 500);
  }
}, { route: '//api/admin/moderate-media', method: 'POST' });
