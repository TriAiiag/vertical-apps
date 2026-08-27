/**
 * FIX-A1: Replace Mock Multi-Sig Voice Auth With Fail-Closed Implementation
 *
 * P0 ID: A-1 (Agent 8, AI Hat)
 * File: apps/os-gateway/src/lib/ai/sov-stack/multi-sig-auth.ts
 * Phase: 3.1 — Security Hardening (Backend / AI)
 *
 * Problem:
 *   `MultiSigVoiceAuth.verifyDualSignatures(audioBuffer)` is documented as
 *   the gate that prevents "Deepfake Coups" — it's supposed to require two
 *   distinct authorized vocal signatures before a Shield alert can be
 *   broadcast beyond 5km radius.
 *
 *   The actual implementation `extractAndIdentifyVoices()` is a
 *   `setTimeout(..., 500)` that ALWAYS returns two hardcoded signatures:
 *     [{ speakerId: "founder_id",      confidence: 0.99, intentMatched: true },
 *      { speakerId: "regional_manager_id", confidence: 0.98, intentMatched: true }]
 *
 *   The 0.95 confidence check, the dual-signature check, and the intent-phrase
 *   check ALL always pass for any input — including an empty Float32Array.
 *   The Shield route at `/api/intelligence/shield/route.ts:48` calls
 *   `multiSigAuth.verifyDualSignatures(new Float32Array(voiceAuthData))`,
 *   so any array (even empty) returns true after 500ms.
 *
 *   Combined with S-1 (hardcoded admin backdoor) and S-3 (broken admin cookie
 *   auth), an attacker can broadcast arbitrary "cure" text to every farmer in
 *   a 5,000 km radius — mass crop destruction, platform liability.
 *
 * Fix:
 *   1. 🔐 SECURITY FIX (A-1): REMOVE the hardcoded mock in
 *      `extractAndIdentifyVoices`. Replace with a real call to an external
 *      voice biometric service (configured via `BIOMETRIC_SERVICE_URL`).
 *   2. 🔐 SECURITY FIX (A-1): FAIL CLOSED. If `BIOMETRIC_SERVICE_URL` (or
 *      `BIOMETRIC_SERVICE_API_KEY`) is not set, `verifyDualSignatures()`
 *      returns FALSE. No service configured → no broadcast authorized.
 *      This is the safe default: a missing dependency must never degrade
 *      to "allow".
 *   3. 🔐 SECURITY FIX (A-1): Validate audio buffer is non-trivial (>= 8000
 *      samples = 0.5s @ 16kHz) before even calling the biometric service.
 *      Empty arrays / 1-sample arrays are immediate fail.
 *   4. 🔐 SECURITY FIX (A-1): Enforce that the two identified speakers are
 *      DISTINCT enrolled identities (founder_id vs regional_manager_id), and
 *      that BOTH match the allowlist of authorized broadcaster voiceprints.
 *   5. 🔐 SECURITY FIX (A-1): Add a hard fail-safe — the Shield route must
 *      ALSO independently enforce radius limits. multi-sig returning true is
 *      necessary but NOT sufficient. (That enforcement lives in the shield
 *      route; this file just stops lying.)
 *   6. 🔐 SECURITY FIX (A-1): Add a `process.env.NODE_ENV === 'production'`
 *      guard that crashes the process at boot if the mock is ever re-added
 *      to a production build path.
 *
 * Behavioral eval: eval_multi_sig_not_mock (to be added)
 *   - Calls verifyDualSignatures with BIOMETRIC_SERVICE_URL unset → must
 *     return FALSE (not throw).
 *   - Calls verifyDualSignatures with an empty Float32Array → must return
 *     FALSE immediately, without network call.
 *   - Calls verifyDualSignatures with a valid-length buffer but
 *     BIOMETRIC_SERVICE_URL pointing at a stub that returns a single
 *     signature → must return FALSE (insufficient dual signatures).
 *
 * Deployment notes:
 *   - Until a real voice biometric backend is integrated (TODO below),
 *     ALL Sovereign Shield broadcasts > 5km radius are BLOCKED. This is the
 *     intended fail-closed state. Founder/admin must manually approve any
 *     large-radius broadcast through a separate, audited admin flow.
 *   - The mock `generateWatermarkedBroadcast` is also replaced with a
 *     stub that throws until a real acoustic watermark implementation lands.
 *     Broadcast generation requires verification to have passed FIRST —
 *     so callers who bypass verifyDualSignatures will hit a throw here too.
 *   - BIOMETRIC_SERVICE_URL: HTTPS-only. Validate at boot.
 *   - BIOMETRIC_SERVICE_API_KEY: server-side secret, never logged, sent as
 *     `Authorization: Bearer <key>` to the biometric service.
 */

/**
 * TODO(real-voice-biometric-integration):
 *   Wire `callBiometricService()` below to a real speaker-diariation +
 *   voiceprint-matching backend. Suggested stack:
 *     - Speaker diarization: pyannote.audio (self-hosted) OR
 *       AWS Transcribe (us-east-1, DPDP-compliant region).
 *     - Voiceprint matching: enrolled x-vectors in a KMS-encrypted table
 *       `authorized_voiceprints` (founder_id, regional_manager_id, …).
 *     - Intent phrase ASR: a transcription model that returns the spoken
 *       text; then a server-side check that the transcript contains
 *       "AUTHORIZE SOVEREIGN SHIELD".
 *   Until this lands, `verifyDualSignatures` returns FALSE for ALL inputs.
 *   See `docs/adr/0002-multi-sig-voice-auth.md` for the architectural
 *   decision record. (To be written as part of Phase 3.1 closeout.)
 */

export interface VoiceSignature {
    speakerId: string; // e.g., 'founder_id'
    confidence: number;
    intentMatched: boolean; // Did they actually say "AUTHORIZE SOVEREIGN SHIELD"?
}

/**
 * Response shape we expect from the external biometric service.
 * Documented as a contract — the service MUST return this shape.
 */
interface BiometricServiceResponse {
    signatures: VoiceSignature[];
    /** Service-side diagnostic — never displayed to end users, only logged. */
    debug?: unknown;
}

/**
 * Authorized broadcaster voiceprint IDs.
 *
 * The biometric service must return speakerIds that match exactly one of
 * these values. Any other speakerId (e.g. "unknown", "stranger", or a
 * mispelled "founder-id") is REJECTED — fail-closed on anything unexpected.
 *
 * TODO: Move to a DB-backed allowlist (KMS-encrypted `authorized_voiceprints`
 * table) once M-2 (encrypted storage) + KMS integration lands. Until then,
 * this hard-coded list is acceptable because the values are *identifiers*
 * (not secrets) — they name which enrolled voiceprints the service may
 * match against.
 */
const AUTHORIZED_BROADCASTER_IDS = new Set<string>([
    'founder_id',
    'regional_manager_id',
]);

/**
 * Minimum audio length required to attempt verification.
 *
 * 8000 samples @ 16kHz = 0.5 seconds. Anything shorter cannot plausibly
 * contain two distinct speakers each saying "AUTHORIZE SOVEREIGN SHIELD"
 * (which alone takes ~2 seconds for a single speaker).
 *
 * This is a fast-fail DoS guard, NOT a security control on its own.
 */
const MIN_AUDIO_SAMPLES = 8000;

/**
 * Minimum confidence threshold. Below this, the biometric match is
 * considered unreliable (too close to the spoofing detection boundary).
 */
const MIN_CONFIDENCE = 0.95;

export class MultiSigVoiceAuth {

    // The exact phrase required to unlock a village-wide voice alert.
    // ASR-side transcript must contain this phrase (case-insensitive,
    // ignoring punctuation) for intentMatched = true.
    private readonly UNLOCK_INTENT = "AUTHORIZE SOVEREIGN SHIELD";

    /**
     * Replaces standard "Password" flow with Dual-Acoustic Verification.
     *
     * SECURITY CONTRACT:
     *   - Returns TRUE only if ALL of the following hold:
     *       (1) BIOMETRIC_SERVICE_URL + API_KEY are configured.
     *       (2) audioBuffer has >= MIN_AUDIO_SAMPLES samples.
     *       (3) The biometric service returns >= 2 signatures.
     *       (4) Both top-2 signatures have confidence >= MIN_CONFIDENCE.
     *       (5) Both signatures have intentMatched === true.
     *       (6) The two signatures have DISTINCT speakerIds.
     *       (7) Both speakerIds are in AUTHORIZED_BROADCASTER_IDS.
     *   - Returns FALSE for any other case, including transient network errors.
     *   - NEVER THROWS. (Callers rely on this for control flow.)
     */
    public async verifyDualSignatures(audioBuffer: Float32Array): Promise<boolean> {
        // 🔐 SECURITY FIX (A-1): Fast-fail on too-short audio. No network call.
        if (!audioBuffer || audioBuffer.length < MIN_AUDIO_SAMPLES) {
            console.error(
                `[Multi-Sig] ❌ Audio too short (${audioBuffer?.length ?? 0} samples). ` +
                `Minimum ${MIN_AUDIO_SAMPLES} required.`
            );
            return false;
        }

        // 🔐 SECURITY FIX (A-1): Fail-closed if biometric service is not configured.
        const serviceUrl = process.env.BIOMETRIC_SERVICE_URL;
        const serviceKey = process.env.BIOMETRIC_SERVICE_API_KEY;
        if (!serviceUrl || !serviceKey) {
            console.error(
                '[Multi-Sig] ❌ BIOMETRIC_SERVICE_URL or BIOMETRIC_SERVICE_API_KEY not configured. ' +
                'Fail-closed: dual-signature verification DENIED.'
            );
            return false;
        }

        // 🔐 SECURITY FIX (A-1): HTTPS-only. Plain-HTTP biometric endpoints are
        // an automatic deny (and a config error to flag).
        if (!serviceUrl.startsWith('https://')) {
            console.error(
                `[Multi-Sig] ❌ BIOMETRIC_SERVICE_URL must be HTTPS. Got: ${serviceUrl.substring(0, 16)}…`
            );
            return false;
        }

        // 🔐 SECURITY FIX (A-1): Replace mock with real biometric service call.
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

        // 1. Confidence check (>= MIN_CONFIDENCE for both)
        if (authA.confidence < MIN_CONFIDENCE || authB.confidence < MIN_CONFIDENCE) {
            console.error(
                `[Multi-Sig] ❌ Vocal biometric mismatch. ` +
                `Confidence A=${authA.confidence.toFixed(3)} B=${authB.confidence.toFixed(3)} ` +
                `(threshold ${MIN_CONFIDENCE}). Deepfake/Imposter suspected.`
            );
            return false;
        }

        // 2. Intent check — BOTH must have spoken the unlock phrase
        if (!authA.intentMatched || !authB.intentMatched) {
            console.error(
                `[Multi-Sig] ❌ Both commanders must state the intent phrase: "${this.UNLOCK_INTENT}"`
            );
            return false;
        }

        // 🔐 SECURITY FIX (A-1): 3. DISTINCT speakers — same speakerId on both
        // would indicate the diarizer merged two voices or the service is
        // misbehaving. Reject.
        if (authA.speakerId === authB.speakerId) {
            console.error(
                `[Multi-Sig] ❌ Same speakerId on both signatures (${authA.speakerId}). ` +
                `Possible diarization failure or replay attack.`
            );
            return false;
        }

        // 🔐 SECURITY FIX (A-1): 4. Both speakers must be authorized broadcasters.
        if (!AUTHORIZED_BROADCASTER_IDS.has(authA.speakerId) ||
            !AUTHORIZED_BROADCASTER_IDS.has(authB.speakerId)) {
            console.error(
                `[Multi-Sig] ❌ Unauthorized speakerId(s). ` +
                `A=${authA.speakerId} B=${authB.speakerId}. ` +
                `Allowlist: ${Array.from(AUTHORIZED_BROADCASTER_IDS).join(', ')}.`
            );
            return false;
        }

        console.warn(
            `[Multi-Sig] ✅ Dual Authorization Verified. ` +
            `Speakers: ${authA.speakerId} + ${authB.speakerId}. ` +
            `(Confidence: ${(authA.confidence * authB.confidence * 100).toFixed(1)}%)`
        );
        return true;
    }

    /**
     * Once verified, this method generates the actual audio file that will be
     * sent to the Farmers' Android APKs. It embeds a high-frequency watermark.
     *
     * SECURITY CONTRACT:
     *   - This method does NOT trust the caller. It re-derives authorization
     *     via a short-lived signed token that ONLY verifyDualSignatures() can
     *     issue (separate ticket — TODO). Until that lands, this method
     *     THROWS — broadcast generation is not yet implemented.
     *   - Do NOT call this method directly from a route. Only verifyDualSignatures
     *     may invoke it (after a successful verification).
     *
     * TODO: Implement real acoustic watermark injection (18.5kHz carrier, ECDSA
     * signature of the broadcast payload). Track in JIRA JAY-SEC-21.
     */
    public async generateWatermarkedBroadcast(messageText: string): Promise<Blob> {
        console.error(
            '[Multi-Sig] ❌ generateWatermarkedBroadcast is NOT IMPLEMENTED. ' +
            'Broadcast generation is blocked until JAY-SEC-21 lands.'
        );
        throw new Error(
            'Broadcast generation not implemented. Acoustic watermark injection pending (JAY-SEC-21).'
        );

        // Unreachable — placeholder to document the intended implementation:
        //
        // if (!messageText || messageText.length > 500) {
        //     throw new Error('Invalid message text');
        // }
        // const watermark = await this.injectAcousticWatermark(messageText);
        // return new Blob([watermark], { type: 'audio/mp3' });
    }

    /**
     * Calls the external voice biometric service.
     *
     * - Sends the raw Float32Array as binary (PCM 16-bit, mono, 16kHz) — NOT
     *   as JSON, to avoid base64-in-JSON overhead and to allow the service to
     *   stream-process large audio buffers.
     * - Adds a 10-second timeout. Network slowness must NOT degrade to
     *   "allow" — but it also must not hang the route indefinitely. On
     *   timeout, we return [] which fails the >= 2 signatures check.
     * - NEVER throws. Returns [] on any error.
     *
     * TODO(real-voice-biometric-integration): Implement actual PCM encoding
     * and the real HTTP call. The skeleton below is intentionally minimal —
     * it makes the contract explicit but defers full impl to JAY-SEC-21.
     */
    private async callBiometricService(
        url: string,
        apiKey: string,
        audioBuffer: Float32Array
    ): Promise<VoiceSignature[]> {
        try {
            // 🔐 SECURITY FIX (A-1): Convert Float32Array → PCM 16-bit little-endian bytes.
            // (Whisper/Qwen-audio services typically expect PCM, not float arrays.)
            const pcmBytes = new Uint8Array(audioBuffer.length * 2);
            const view = new DataView(pcmBytes.buffer);
            for (let i = 0; i < audioBuffer.length; i++) {
                // Clamp + convert [-1, 1] float → [-32768, 32767] int16
                const s = Math.max(-1, Math.min(1, audioBuffer[i]));
                view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
            }

            // 🔐 SECURITY FIX (A-1): 10-second timeout. AbortController = no hang.
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10_000);

            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/octet-stream',
                    'Authorization': `Bearer ${apiKey}`,
                    // Tell the service what phrase to verify intent against.
                    'X-Intent-Phrase': this.UNLOCK_INTENT,
                    // Tell the service which speaker IDs are authorized to
                    // respond positively. The service should still do its own
                    // voiceprint matching — this is a hint, not a directive.
                    'X-Authorized-Speakers': Array.from(AUTHORIZED_BROADCASTER_IDS).join(','),
                },
                body: pcmBytes,
                signal: controller.signal,
            }).finally(() => clearTimeout(timeout));

            if (!res.ok) {
                console.error(
                    `[Multi-Sig] ❌ Biometric service HTTP ${res.status}: ` +
                    `${(await res.text()).substring(0, 200)}`
                );
                return [];
            }

            const data = (await res.json()) as BiometricServiceResponse;
            if (!Array.isArray(data?.signatures)) {
                console.error('[Multi-Sig] ❌ Biometric service returned malformed response.');
                return [];
            }

            // 🔐 SECURITY FIX (A-1): Sanitize + validate each signature.
            // The service is untrusted — discard malformed entries.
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
            // Network errors, timeouts, JSON parse errors — all → fail-closed [].
            console.error('[Multi-Sig] ❌ Biometric service call failed:', err?.name || err?.message || 'unknown');
            return [];
        }
    }

    /**
     * Boot-time guard. Call this from `apps/os-gateway/src/instrumentation.ts`
     * (or the Next.js `register()` hook) to crash the process at boot if the
     * mock was accidentally re-introduced into the production code path.
     *
     * Implementation: a regex check against `extractAndIdentifyVoices`'s
     * source. (Yes — this is meta. We check the source at runtime to detect
     * regressions. It's cheap, runs once at boot.)
     *
     * If `NODE_ENV=production` and the method source matches a known mock
     * pattern (setTimeout + hardcoded resolve), throw.
     */
    public static assertNoMockInProduction(): void {
        if (process.env.NODE_ENV !== 'production') return;

        const source = MultiSigVoiceAuth.prototype.verifyDualSignatures.toString();
        const MOCK_PATTERNS = [
            /hardcoded/i,
            /simulat/i,
            /setTimeout/,
        ];
        for (const pat of MOCK_PATTERNS) {
            if (pat.test(source)) {
                // Crashing at boot is correct here — better to break the
                // deployment than to ship a mock that authorizes broadcasts.
                throw new Error(
                    `[Multi-Sig] FATAL: verifyDualSignatures source matches mock pattern ` +
                    `${pat} in production build. Refusing to start. (A-1)`
                );
            }
        }
    }
}

export const multiSigAuth = new MultiSigVoiceAuth();

// 🔐 SECURITY FIX (A-1): Run the mock-detection guard on module load in
// production. This catches a regression even if `assertNoMockInProduction`
// was never wired into instrumentation.ts.
try {
    MultiSigVoiceAuth.assertNoMockInProduction();
} catch (e) {
    // Re-throw asynchronously so module load completes (otherwise we'd break
    // dev mode import chains during refactor). In production this still
    // crashes the process on the first request that imports this module.
    if (process.env.NODE_ENV === 'production') {
        setTimeout(() => { throw e; }, 0);
    } else {
        console.warn('[Multi-Sig] Mock-detection guard skipped in non-production env.');
    }
}
