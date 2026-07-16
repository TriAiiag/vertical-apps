import { NextRequest, NextResponse } from 'next/server';
import { identifyDisease } from '@/lib/ai/disease-detection';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from "@/lib/security/ip-utils";
import { requireFarmerSession } from "@/lib/security/route-guards";

export async function POST(req: NextRequest) {
    const authResult = await requireFarmerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    try {
        const ip = getClientIP(req as any);
        const isLimited = await checkRateLimit(ip, 'ambassador_vision', 5, 60 * 1000);
        if (isLimited) {
            return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
        }

        const { image } = await req.json();

        if (!image) {
            return NextResponse.json({ error: 'No image provided' }, { status: 400 });
        }

        // PHASE 6.5: AMBASSADOR DEMO OVERRIDE
        // The production AgronomyAgent requires a 4-image Soil-Crop set.
        // For the Ambassador Portfolio Demo, we simulate the set using the primary upload.
        const imageSet = [image, image, image, image];

        console.warn("Ambassador: Triggering AgronomyAgent 'Vision' Demo...");

        // Call the real business logic
        const analysis = await identifyDisease(imageSet, 14.6, 77.8, undefined, undefined, 'Unknown', undefined, 'ambassador-demo');

        return NextResponse.json({
            success: true,
            analysis,
            message: `Ambassador: Analysis complete. I have identified a ${analysis.disease_name} using the Jayeone Dual-Model RLA pipeline.`
        });

    } catch (error: any) {
        console.error("Ambassador Vision Error:", error.message);
        return NextResponse.json({
            error: 'Vision Analysis Failed',
            details: error.message
        }, { status: 500 });
    }
}
