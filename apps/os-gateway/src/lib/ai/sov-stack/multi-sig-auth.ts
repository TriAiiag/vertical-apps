/**
 * PHASE 5.2.1: MULTI-SIG VOICE AUTHORIZATION (Fail-Closed Hardened)
 * 
 * Objective: Prevent "Deepfake Coups." A hacker with an audio sample cannot send
 * a malicious Sovereign Shield alert.
 * 
 * Security Logic:
 * - Requires two distinct, authorized vocal signatures in the same acoustic context.
 * - Minimum 8000 samples (0.5s @ 16kHz) to prevent trivial bypasses.
 * - Verified against external biometric service over HTTPS with authorized speaker allowlist.
 * - Fail-closed: returns false if service is unconfigured or unreachable.
 */

export interface VoiceSignature {
    speakerId: string; // e.g., 'founder_id'
    confidence: number;
    intentMatched: boolean; // Did they actually say "AUTHORIZE SOVEREIGN SHIELD"?
}

interface BiometricServiceResponse {
    signatures: VoiceSignature[];
}

const AUTHORIZED_BROADCASTER_IDS = new Set<string>([
    'founder_id',
    'regional_manager_id',
]);

const ALLOWED_BIOMETRIC_HOSTS = new Set<string>([
    'biometrics.jayeon.farm',
    'auth.jayeon.farm',
    'sov-biometrics.internal',
    'localhost',
    '127.0.0.1',
]);

const MIN_AUDIO_SAMPLES = 8000;
const MAX_AUDIO_SAMPLES = 1_600_000; // ~100 seconds @ 16kHz
const MIN_CONFIDENCE = 0.95;

export class MultiSigVoiceAuth {
    private readonly UNLOCK_INTENT = "AUTHORIZE SOVEREIGN SHIELD";

    /**
     * Replaces standard "Password" flow with Dual-Acoustic Verification.
     * Fail-closed on any error or missing dependency.
     */
    public async verifyDualSignatures(audioBuffer: Float32Array): Promise<boolean> {
        if (!audioBuffer || audioBuffer.length < MIN_AUDIO_SAMPLES || audioBuffer.length > MAX_AUDIO_SAMPLES) {
            console.error(
                `[Multi-Sig] ❌ Audio invalid size (${audioBuffer?.length ?? 0} samples). ` +
                `Must be between ${MIN_AUDIO_SAMPLES} and ${MAX_AUDIO_SAMPLES} samples.`
            );
            return false;
        }

        const serviceUrl = process.env.BIOMETRIC_SERVICE_URL;
        const serviceKey = process.env.BIOMETRIC_SERVICE_API_KEY;
        if (!serviceUrl || !serviceKey) {
            console.error(
                '[Multi-Sig] ❌ BIOMETRIC_SERVICE_URL or BIOMETRIC_SERVICE_API_KEY not configured. ' +
                'Fail-closed: dual-signature verification DENIED.'
            );
            return false;
        }

        let parsedUrl: URL;
        try {
            parsedUrl = new URL(serviceUrl);
        } catch {
            console.error(`[Multi-Sig] ❌ Invalid BIOMETRIC_SERVICE_URL.`);
            return false;
        }

        if (parsedUrl.protocol !== 'https:' && parsedUrl.hostname !== 'localhost' && parsedUrl.hostname !== '127.0.0.1') {
            console.error(
                `[Multi-Sig] ❌ BIOMETRIC_SERVICE_URL must be HTTPS. Got non-HTTPS endpoint.`
            );
            return false;
        }

        if (!ALLOWED_BIOMETRIC_HOSTS.has(parsedUrl.hostname)) {
            console.error(
                `[Multi-Sig] ❌ Host "${parsedUrl.hostname}" not in ALLOWED_BIOMETRIC_HOSTS.`
            );
            return false;
        }

        const signatures = await this.callBiometricService(serviceUrl, serviceKey, audioBuffer);

        if (signatures.length < 2) {
            console.error(
                `[Multi-Sig] ❌ Only ${signatures.length} voice(s) detected. ` +
                `Requires two authorized commanders.`
            );
            return false;
        }

        const authA = signatures[0];
        const authB = signatures[1];

        // 1. Confidence Check & Range Validation
        if (
            authA.confidence < MIN_CONFIDENCE || authA.confidence > 1.0 ||
            authB.confidence < MIN_CONFIDENCE || authB.confidence > 1.0
        ) {
            console.error(
                `[Multi-Sig] ❌ Vocal biometric mismatch or out-of-bounds confidence. ` +
                `Confidence A=${authA.confidence.toFixed(3)} B=${authB.confidence.toFixed(3)}.`
            );
            return false;
        }

        // 2. Intent Check
        if (!authA.intentMatched || !authB.intentMatched) {
            console.error(
                `[Multi-Sig] ❌ Both commanders must state the intent phrase: "${this.UNLOCK_INTENT}"`
            );
            return false;
        }

        // 3. Distinct Speakers
        if (authA.speakerId === authB.speakerId) {
            console.error(
                `[Multi-Sig] ❌ Same speakerId on both signatures (${authA.speakerId}). ` +
                `Possible replay attack.`
            );
            return false;
        }

        // 4. Authorized Broadcaster Allowlist
        if (!AUTHORIZED_BROADCASTER_IDS.has(authA.speakerId) ||
            !AUTHORIZED_BROADCASTER_IDS.has(authB.speakerId)) {
            console.error(
                `[Multi-Sig] ❌ Unauthorized speakerId(s). A=${authA.speakerId} B=${authB.speakerId}.`
            );
            return false;
        }

        console.warn(
            `[Multi-Sig] ✅ Dual Authorization Verified. ` +
            `Speakers: ${authA.speakerId} + ${authB.speakerId}.`
        );
        return true;
    }

    public async generateWatermarkedBroadcast(messageText: string): Promise<Blob> {
        console.error(
            '[Multi-Sig] ❌ generateWatermarkedBroadcast is disabled until cryptographic watermark module is linked.'
        );
        throw new Error(
            'Broadcast generation requires verified acoustic watermark module.'
        );
    }

    private async callBiometricService(
        url: string,
        apiKey: string,
        audioBuffer: Float32Array
    ): Promise<VoiceSignature[]> {
        try {
            const pcmBytes = new Uint8Array(audioBuffer.length * 2);
            const view = new DataView(pcmBytes.buffer);
            for (let i = 0; i < audioBuffer.length; i++) {
                const s = Math.max(-1, Math.min(1, audioBuffer[i]));
                view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
            }

            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/octet-stream',
                    'Authorization': `Bearer ${apiKey}`,
                    'X-Intent-Phrase': this.UNLOCK_INTENT,
                },
                body: pcmBytes,
                signal: AbortSignal.timeout(10_000),
            });

            if (!res.ok) {
                console.error(`[Multi-Sig] ❌ Biometric service HTTP ${res.status}`);
                return [];
            }

            const data = (await res.json()) as BiometricServiceResponse;
            if (!Array.isArray(data?.signatures)) {
                console.error('[Multi-Sig] ❌ Biometric service returned malformed response.');
                return [];
            }

            const clean: VoiceSignature[] = [];
            for (const sig of data.signatures) {
                if (
                    typeof sig?.speakerId === 'string' &&
                    typeof sig?.confidence === 'number' &&
                    typeof sig?.intentMatched === 'boolean'
                ) {
                    clean.push({
                        speakerId: sig.speakerId,
                        confidence: sig.confidence,
                        intentMatched: sig.intentMatched,
                    });
                }
            }
            return clean;
        } catch (err: any) {
            console.error('[Multi-Sig] ❌ Biometric service call failed:', err?.name || err?.message || 'unknown');
            return [];
        }
    }
}

export const multiSigAuth = new MultiSigVoiceAuth();
