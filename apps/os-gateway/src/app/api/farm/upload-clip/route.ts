import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';
import { requireFarmerSession } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';

/**
 * 📹 FARM CLIP UPLOAD — uses EXISTING harvest_logs + farm-media infrastructure
 *
 * This route receives clips from the GoLiveScreen and stores them as
 * harvest_log entries. This is NOT a new table — it reuses the existing
 * journal/harvest_logs infrastructure that already powers:
 *   - /journal page (farmer's photo feed)
 *   - /store live feed (farm-to-customer trust)
 *
 * The clip is stored in the EXISTING 'farm-media' Supabase Storage bucket
 * (same bucket used for farmer verification videos and passbook uploads).
 *
 * 🔒 PRIVACY: GPS stored in harvest_logs.gps_lat/gps_long for verification.
 *    The /journal page already shows GPS at neighborhood level.
 *
 * 🔒 NO LIMITS: Farmers can upload as many clips as they want.
 *    The purpose is to show the difficulty and beauty of farming.
 *    Chinese platforms (Pinduoduo, Douyin) have NO upload limits for farmers —
 *    more content = more trust = more sales.
 *
 * Storage: Supabase Storage (farm-media bucket, already exists).
 *    For Phase 2 (video at scale), migrate to Cloudflare R2 ($0 bandwidth).
 */

const MAX_BASE64_SIZE = 10 * 1024 * 1024 * 1.37; // 10MB binary

export async function POST(req: NextRequest) {
    const ip = getClientIP(req);
    const isLimited = await checkRateLimit(ip, 'upload-clip', 10, 60 * 1000);
    if (isLimited) {
        return apiError('Too many uploads. Please wait.', 429);
    }

    const authResult = await requireFarmerSession(req);
    if (authResult) return authResult;

    try {
        const body = await req.json();
        const { clipId, clipName, clipData, gps, gpsVerified, recordedAt } = body as {
            clipId: string;
            clipName: string;
            clipData: string;
            gps?: { lat: number; lng: number; accuracy: number } | null;
            gpsVerified: boolean;
            recordedAt: string;
        };

        if (!clipId || !clipName || !clipData) {
            return apiError('Missing required fields.', 400);
        }

        if (!clipData.startsWith('data:image/')) {
            return apiError('Invalid clip format.', 400);
        }

        if (clipData.length > MAX_BASE64_SIZE) {
            return apiError('Clip too large. Max 10MB.', 413);
        }

        // Extract base64
        const matches = clipData.match(/^data:(image\/[a-z]+);base64,(.+)$/);
        if (!matches) {
            return apiError('Invalid base64 format.', 400);
        }
        const contentType = matches[1];
        const base64Data = matches[2];
        const buffer = Buffer.from(base64Data, 'base64');

        const ext = contentType === 'image/png' ? 'png' : 'jpg';
        const filePath = `go-live/${clipId}.${ext}`;

        const supabase = getSupabaseServerAdmin();

        // Upload to EXISTING farm-media bucket
        const { error: uploadError } = await supabase.storage
            .from('farm-media')
            .upload(filePath, buffer, { contentType, upsert: false });

        if (uploadError) {
            console.error('[UploadClip] Storage error:', uploadError.message);
            return apiError('Failed to store clip.', 500);
        }

        // Get public URL (farm-media bucket already exists and is configured)
        const { data: urlData } = supabase.storage
            .from('farm-media')
            .getPublicUrl(filePath);

        // Store as a harvest_log entry (EXISTING table, EXISTING infrastructure)
        // This makes the clip automatically appear in /journal page
        const { error: dbError } = await supabase
            .from('harvest_logs')
            .insert({
                crop_name: clipName,
                image_url: urlData.publicUrl,
                notes: `Farm clip from Go Live — ${gpsVerified ? 'GPS verified' : 'GPS not available'}`,
                gps_lat: gps?.lat || null,
                gps_long: gps?.lng || null,
                created_at: recordedAt,
            });

        if (dbError) {
            console.warn('[UploadClip] harvest_logs insert error:', dbError.message);
            // Clip is in Storage — don't fail
        }

        return apiSuccess({
            clipId,
            clipUrl: urlData.publicUrl,
            gpsVerified,
            message: 'Clip uploaded! It will appear in the Farm Journal.',
        });

    } catch (error: any) {
        console.error('[UploadClip] Error:', error);
        return apiError('Internal server error.', 500);
    }
}
