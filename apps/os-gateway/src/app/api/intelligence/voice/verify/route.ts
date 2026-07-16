import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireAdminSession } from "@/lib/security/route-guards";
import { createVerify, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * 🔐 PHASE 14: ACOUSTIC WATERMARKING (VOICE SECURITY)
 *
 * This route verifies the cryptographic signature of a voice note
 * from a known authority (e.g., Founder, Village Elder).
 * This prevents Deepfake spoofing attacks on the community.
 *
 * 🔒 PATCH 8 v2: Replaces the mock `startsWith('SIG_VALID_')` check with
 * real cryptographic verification using node:crypto:
 *   - ECDSA verification via createVerify (when public_key column is populated)
 *   - HMAC-SHA256 fallback via timingSafeEqual (when symmetric_key is populated)
 *   - Fail-closed if neither key exists
 *
 * SQL migration required: see patch8_voice_signatures_migration.sql
 * Adds `public_key TEXT` and `symmetric_key TEXT` columns to voice_signatures table.
 */

export async function POST(req: NextRequest) {
    const authResult = await requireAdminSession(req);
    if (authResult) return authResult;

    try {
        const supabase = getSupabaseServerAdmin();
        const body = await req.json();

        const {
            speakerName,
            signature,
            audioHash,
            watermarkFrequency
        } = body as {
            speakerName: string;
            signature: string;
            audioHash: string;
            watermarkFrequency: number;
        };

        if (!speakerName || !signature || !audioHash) {
            return NextResponse.json({ error: "Missing verification metadata." }, { status: 400 });
        }

        // 1. Fetch the voice signature record for this authorized speaker
        const { data: voiceSig, error } = await supabase
            .from('voice_signatures')
            .select('authorized_speaker_name, watermark_frequency_hz, voice_clone_model, public_key, symmetric_key')
            .eq('authorized_speaker_name', speakerName)
            .single();

        if (error || !voiceSig) {
            return NextResponse.json({
                verified: false,
                reason: "Speaker not found in authorized register."
            }, { status: 404 });
        }

        // 2. Check watermark frequency match
        const isWatermarkPresent = watermarkFrequency === voiceSig.watermark_frequency_hz;

        // 3. CRYPTOGRAPHIC VERIFICATION (real, not mock)
        let isSignatureValid = false;
        let verificationMethod = 'NONE';

        try {
            if (voiceSig.public_key) {
                // ECDSA verification using the stored public key (PEM format)
                const verifier = createVerify('SHA256');
                verifier.update(audioHash);
                verifier.end();

                // Signature is hex-encoded ECDSA signature
                const signatureBuffer = Buffer.from(signature, 'hex');
                isSignatureValid = verifier.verify(
                    voiceSig.public_key,
                    signatureBuffer
                );
                verificationMethod = 'ECDSA-P256-SHA256';
            } else if (voiceSig.symmetric_key) {
                // HMAC-SHA256 fallback (for systems without asymmetric keys)
                const hmac = createHmac('sha256', voiceSig.symmetric_key);
                hmac.update(audioHash);
                const expectedSignature = hmac.digest('hex');

                // Constant-time comparison to prevent timing attacks
                const expectedBuffer = Buffer.from(expectedSignature, 'hex');
                const providedBuffer = Buffer.from(signature, 'hex');

                if (expectedBuffer.length === providedBuffer.length) {
                    isSignatureValid = timingSafeEqual(expectedBuffer, providedBuffer);
                }
                verificationMethod = 'HMAC-SHA256';
            } else {
                // Neither key is configured — fail closed
                console.warn(`[VoiceVerify] No cryptographic key configured for speaker: ${speakerName}`);
                isSignatureValid = false;
                verificationMethod = 'NO_KEY_CONFIGURED';
            }
        } catch (cryptoError) {
            // Malformed signature, invalid key, or other crypto error — fail closed
            console.warn(`[VoiceVerify] Signature verification failed for ${speakerName}:`, cryptoError);
            isSignatureValid = false;
            verificationMethod = 'VERIFICATION_ERROR';
        }

        const verified = isWatermarkPresent && isSignatureValid;

        return NextResponse.json({
            success: true,
            verified: verified,
            metadata: {
                speaker: speakerName,
                method: verificationMethod,
                watermarkMatch: isWatermarkPresent
            },
            message: verified
                ? "Voice AUTHENTICITY verified via cryptographic signature."
                : "CRITICAL: Voice signature mismatch detected. Possible Deepfake."
        });

    } catch (error: any) {
        console.error("Voice Verification Error:", error);
        return NextResponse.json(
            { error: "Internal server error during voice verification" },
            { status: 500 }
        );
    }
}
