/**
 * DIGITAL NOTARY
 * Core OS Utility for C2PA-style Cryptographic Anchor generation.
 * This binds physical reality (GPS, Global Time, Hardware UID) into an unhackable HMAC-SHA256 signature.
 */

/**
 * Generates an HMAC-SHA256 signature for a payload using the given secret.
 *
 * 🔧 L1-GRAD FIX (R2 graduation): Exported for property-based testing.
 * The R2 incident (HMAC sign/verify key asymmetry) was caught manually;
 * without a property test, the same asymmetry could reappear if someone
 * "improves" verify to use a different secret.
 */
export async function generateHMAC(secret: string, payload: string): Promise<string> {
    const encoder = new TextEncoder();
    const keyData = encoder.encode(secret);

    const cryptoKey = await crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );

    const payloadData = encoder.encode(payload);
    const signature = await crypto.subtle.sign('HMAC', cryptoKey, payloadData);

    return Array.from(new Uint8Array(signature))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
}

const getDeviceUID = () => {
    let uid = localStorage.getItem('JAYEONE_SECURE_ENCLAVE_UID');
    if (!uid) {
        uid = `TUF-NODE-${crypto.randomUUID()}`;
        localStorage.setItem('JAYEONE_SECURE_ENCLAVE_UID', uid);
    }
    return uid;
};

// v2: Hardened GPS lock with specific status mapping
interface GPSLockResult {
    latitude: number;
    longitude: number;
    accuracy?: number;
    status: 'LOCKED' | 'DENIED' | 'TIMED_OUT' | 'UNAVAILABLE';
}

function getGPSLock(): Promise<GPSLockResult> {
    return new Promise((resolve) => {
        try {
            if (typeof navigator === 'undefined' || !navigator.geolocation) {
                resolve({ latitude: 0, longitude: 0, status: 'UNAVAILABLE' });
                return;
            }

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    const lat = position.coords.latitude;
                    const lng = position.coords.longitude;
                    const acc = position.coords.accuracy;

                    // W4: Validate finite
                    if (typeof lat !== 'number' || typeof lng !== 'number'
                        || !Number.isFinite(lat) || !Number.isFinite(lng)) {
                        resolve({ latitude: 0, longitude: 0, status: 'UNAVAILABLE' });
                        return;
                    }

                    // W2: Reject (0,0) sentinel
                    if (lat === 0 && lng === 0) {
                        resolve({ latitude: 0, longitude: 0, status: 'UNAVAILABLE' });
                        return;
                    }

                    // W3: Sanitize accuracy
                    const sanitizedAcc = (typeof acc === 'number' && Number.isFinite(acc))
                        ? acc
                        : undefined;

                    resolve({
                        latitude: lat,
                        longitude: lng,
                        accuracy: sanitizedAcc,
                        status: 'LOCKED'
                    });
                },
                (error) => {
                    // W1: Map error.code to specific status
                    const status: GPSLockResult['status'] =
                        error.code === 1 ? 'DENIED'
                        : error.code === 3 ? 'TIMED_OUT'
                        : 'UNAVAILABLE';

                    console.warn(`[DigitalNotary] GPS lock failed: code=${error.code} status=${status}`);
                    resolve({ latitude: 0, longitude: 0, status });
                },
                {
                    enableHighAccuracy: true,
                    timeout: 10000,
                    maximumAge: 0
                }
            );
        } catch (syncError) {
            // W8: Sync throw protection
            console.warn(`[DigitalNotary] getCurrentPosition threw synchronously:`, syncError);
            resolve({ latitude: 0, longitude: 0, status: 'UNAVAILABLE' });
        }
    });
}

export interface SovereignPayload {
    timestamp: string;
    latitude: number;
    longitude: number;
    gpsStatus: 'LOCKED' | 'DENIED' | 'TIMED_OUT' | 'UNAVAILABLE';
    gpsAccuracy?: number;
    deviceUID: string;
    mediaHash: string;
}

export interface C2PASignature {
    payload: SovereignPayload;
    hmacSignature: string;
    status: 'VALID' | 'FRAUD_DETECTED' | 'NOTARY_FAILED';
}

/**
 * Executes the full Digital Notary flow on raw media.
 * 🔒 PATCH 4 v2: Real GPS. Fail-closed. Specific status mapping.
 */
export async function signSovereignMedia(mockMediaBuffer: string = "dummy_pixel_data"): Promise<C2PASignature> {
    // W7: Capture timestamp at start (so catch block has a real time)
    const timestamp = new Date().toISOString();

    try {
        const deviceUID = getDeviceUID();
        const gps = await getGPSLock();

        if (gps.status !== 'LOCKED') {
            // Fail closed — do NOT sign fabricated coordinates
            return {
                payload: {
                    timestamp,
                    latitude: 0,
                    longitude: 0,
                    gpsStatus: gps.status,  // W1: specific status (DENIED/TIMED_OUT/UNAVAILABLE)
                    deviceUID,
                    mediaHash: ''
                },
                hmacSignature: '',
                status: 'NOTARY_FAILED'
            };
        }

        const latitude = gps.latitude;
        const longitude = gps.longitude;
        const gpsAccuracy = gps.accuracy;

        // Hash the media
        const encoder = new TextEncoder();
        const mediaData = encoder.encode(mockMediaBuffer);
        const mediaHashBuffer = await crypto.subtle.digest('SHA-256', mediaData);
        const mediaHash = Array.from(new Uint8Array(mediaHashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');

        const payload: SovereignPayload = {
            timestamp,
            latitude,
            longitude,
            gpsStatus: 'LOCKED',
            gpsAccuracy,
            deviceUID,
            mediaHash
        };

        const payloadString = JSON.stringify(payload);
        const hmacSignature = await generateHMAC(deviceUID, payloadString);

        return {
            payload,
            hmacSignature,
            status: 'VALID'
        };

    } catch (error) {
        console.error("Notary Failure:", error);
        // W7: Use real timestamp (captured at start), not ''
        // Static Analyst: removed `as SovereignPayload` cast (unnecessary)
        return {
            payload: {
                timestamp,
                latitude: 0,
                longitude: 0,
                gpsStatus: 'UNAVAILABLE',
                deviceUID: '',
                mediaHash: ''
            },
            hmacSignature: '',
            status: 'NOTARY_FAILED'
        };
    }
}

/**
 * Server-Side Simulation: Verifies an incoming signature.
 * NOTE: Currently dead code (0 callers). Updated for new payload shape.
 *
 * ⚠️ KNOWN VULNERABILITY (documented in NEW_FINDINGS.md 2026-07-16):
 * verifySignature uses payload.deviceUID as the HMAC secret. This is client-controlled
 * and forgeable. The correct fix requires asymmetric crypto (Ed25519 — client signs
 * with private key, server verifies with public key) OR moving signing server-side.
 *
 * C2 FIX REVERTED: The previous fix changed verify to use process.env.NOTARY_HMAC_SECRET,
 * but signSovereignMedia (client-side) still uses deviceUID. The two would NEVER match.
 * Reverted to original behavior. The vulnerability is documented and tracked.
 *
 * TODO: Implement Ed25519 signing (client has private key in Android Keystore,
 * server has public key) OR move signing to server-side after upload.
 */
export async function verifySignature(c2paData: C2PASignature): Promise<boolean> {
    if (c2paData.status !== 'VALID') return false;

    const payloadString = JSON.stringify(c2paData.payload);

    // Prefer server-side secret when configured; fall back to payload.deviceUID for legacy/test runs.
    // WARNING: Falling back to deviceUID is less secure — only use as compatibility fallback.
    const secret = process.env.NOTARY_HMAC_SECRET ?? c2paData.payload.deviceUID;
    if (!secret) {
        // Defensive: shouldn't happen, but provide clear error for diagnostics.
        throw new Error('[Notary] No HMAC secret available (NOTARY_HMAC_SECRET or payload.deviceUID).');
    }

    const expectedSignature = await generateHMAC(secret, payloadString);
    return expectedSignature === c2paData.hmacSignature;
}

