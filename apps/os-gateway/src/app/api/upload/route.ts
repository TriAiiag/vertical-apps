import { NextResponse } from 'next/server';
import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { apiError } from '@/lib/api-utils';

export const dynamic = 'force-dynamic'; // Prevent Next.js from prerendering this API route at build time

const ALLOWED_ORIGINS = [
    process.env.NEXT_PUBLIC_SITE_URL || 'https://jayeoneos-gateway.vercel.app',
    ...(process.env.NODE_ENV !== 'production' ? ['http://localhost:3000', 'http://localhost:5173'] : []),
];

function getCorsHeaders(origin?: string | null) {
    const allowedOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
    return {
        'Access-Control-Allow-Origin': allowedOrigin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };
}

export async function OPTIONS(request: Request) {
    return NextResponse.json({}, { headers: getCorsHeaders(request.headers.get('origin')) });
}

export async function POST(request: NextRequest) {
    try {
        const unauthorized = await requireAdminSession(request);
        if (unauthorized) {
            return NextResponse.json(
                { success: false, error: 'Unauthorized' },
                { status: 401, headers: getCorsHeaders(request.headers.get('origin')) }
            );
        }

        // Initialize Supabase Client INSIDE the handler so Next.js doesn't crash on build
        const supabase = getSupabaseServerAdmin();

        const payload = await request.json();
        const { id, cropIdentifier, lat, lng, notes, base64Image, timestamp } = payload;

        if (!base64Image || !notes) {
            return new NextResponse(JSON.stringify({ success: false, error: 'Missing critical payload data' }), { status: 400, headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request.headers.get('origin')) } });
        }

        // 🛡️ DoS / Payload Size Protection: Cap base64 string at 7MB (~5MB binary)
        if (typeof base64Image !== 'string' || base64Image.length > 7 * 1024 * 1024) {
            return new NextResponse(JSON.stringify({ success: false, error: 'Image payload exceeds 5MB limit' }), { status: 400, headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request.headers.get('origin')) } });
        }

        // 🛡️ Sanitize crop identifier against path traversal / object injection
        const safeCropTag = (typeof cropIdentifier === 'string' ? cropIdentifier : 'crop').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50);

        // --- STEP 1: Process Image for Supabase Storage ---
        // Convert the Base64 string from the Android App back into a raw binary buffer
        const imageBuffer = Buffer.from(base64Image, 'base64');
        const fileName = `${safeCropTag}_${Date.now()}.jpg`;
        const exifr = (await import('exifr')).default;
        const sharp = (await import('sharp')).default;

        const gpsData = await exifr.gps(imageBuffer).catch(() => null);
        
        const cleanBuffer = await sharp(imageBuffer)
            .jpeg({ quality: 85 })
            .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
            .toBuffer();

        // Upload to the Supabase 'jayeone-vault' bucket
        const { error: uploadError } = await supabase.storage
            .from('jayeone-vault')
            .upload(fileName, cleanBuffer, {
                contentType: 'image/jpeg',
                cacheControl: '3600',
                upsert: false
            });

        if (uploadError) {
            console.error("Storage Error:", uploadError);
            throw new Error("Failed to save image to Vault");
        }

        // Generate the Public CDN URL for the Marketing Storefront
        const { data: publicUrlData } = supabase.storage
            .from('jayeone-vault')
            .getPublicUrl(fileName);

        // --- STEP 2: Insert Telemetry into PostgreSQL Database ---
        const { error: dbError } = await supabase
            .from('harvest_logs')
            .insert([
                {
                    android_id: typeof id === 'string' ? id.slice(0, 100) : null,
                    crop_tag: safeCropTag,
                    latitude: typeof lat === 'number' ? lat : null,
                    longitude: typeof lng === 'number' ? lng : null,
                    telugu_notes: typeof notes === 'string' ? notes.slice(0, 1000) : '',
                    image_url: publicUrlData.publicUrl,
                    captured_at: timestamp ? new Date(timestamp).toISOString() : new Date().toISOString()
                }
            ]);

        if (dbError) {
            console.error("Database Error:", dbError.message, dbError.details);
            throw new Error('Database operation failed');
        }

        return NextResponse.json({
            success: true,
            message: 'Payload verified and permanently saved to Supabase Cloud.',
            imageUrl: publicUrlData.publicUrl
        }, { headers: getCorsHeaders(request.headers.get('origin')) });

    } catch (e: unknown) {
        console.error("Gateway Ingestion Error:", e);
        const errorMessage = e instanceof Error ? e.message : 'Internal Server Error';
        return new NextResponse(JSON.stringify({ success: false, error: errorMessage }), { status: 500, headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request.headers.get('origin')) } });
    }
}
