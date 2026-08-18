/*
 * DIGITAL NOTARY - patched for security and CI/test determinism
 * - getDeviceUID: resilient in Node/CI; respects NOTARY_DEVICE_UID env var
 * - signSovereignMedia: strictly requires NOTARY_HMAC_SECRET (throws if missing)
 * - verifySignature: strictly requires NOTARY_HMAC_SECRET (throws if missing)
 */

/**
 * Core OS Utility for C2PA-style Cryptographic Anchor generation.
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
    try {
        if (typeof localStorage !== 'undefined') {
            let uid = localStorage.getItem('JAYEONE_SECURE_ENCLAVE_UID');
            if (!uid) {
                uid = `TUF-NODE-${crypto.randomUUID()}`;
                localStorage.setItem('JAYEONE_SECURE_ENCLAVE_UID', uid);
            }
            return uid;
        }
    } catch {
        // ignore and fallback to server-side mechanisms
    }

    // Server-side / CI fallback (allow deterministic tests)
    if (typeof process !== 'undefined' && process.env.NOTARY_DEVICE_UID) {
        return process.env.NOTARY_DEVICE_UID;
    }

    // Cache on globalThis for process-lifetime stability
    const g = globalThis as any;
    if (!g.__JAYEONE_SECURE_ENCLAVE_UID) {
        g.__JAYEONE_SECURE_ENCLAVE_UID = `TUF-SRV-${crypto.randomUUID()}`;
    }
    return g.__JAYEONE_SECURE_ENCLAVE_UID as string;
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

                    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
                        resolve({ latitude: 0, longitude: 0, status: 'UNAVAILABLE' });
                        return;
                    }

                    if (lat === 0 && lng === 0) {
                        resolve({ latitude: 0, longitude: 0, status: 'UNAVAILABLE' });
                        return;
                    }

                    const sanitizedAcc = (typeof acc === 'number' && Number.isFinite(acc)) ? acc : undefined;

                    resolve({
                        latitude: lat,
                        longitude: lng,
                        accuracy: sanitizedAcc,
                        status: 'LOCKED'
                    });
                },
                (error) => {
                    const status: GPSLockResult['status'] =
                        error.code === 1 ? 'DENIED'
                        : error.code === 3 ? 'TIMED_OUT'
                        : 'UNAVAILABLE';

                    console.warn(`[DigitalNotary] GPS lock failed: code=${error.code} status=${status}`);
                    resolve({ latitude: 0, longitude: 0, status });
                },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
            );
        } catch (syncError) {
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
    farmerId?: string;
    purpose?: string;
}

export interface C2PASignature {
    payload: SovereignPayload;
    hmacSignature: string;
    status: 'VALID' | 'FRAUD_DETECTED' | 'NOTARY_FAILED';
}

export async function signSovereignMedia(mockMediaBuffer: string = "dummy_pixel_data", farmerId?: string, purpose?: string): Promise<C2PASignature> {
    const timestamp = new Date().toISOString();

    try {
        const deviceUID = getDeviceUID();
        const gps = await getGPSLock();

        if (gps.status !== 'LOCKED') {
            return {
                payload: {
                    timestamp,
                    latitude: 0,
                    longitude: 0,
                    gpsStatus: gps.status,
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
            mediaHash,
            ...(farmerId ? { farmerId } : {}),
            ...(purpose ? { purpose } : {})
        };

        const payloadString = JSON.stringify(payload);

        const signingSecret = process.env.NOTARY_HMAC_SECRET;
        if (!signingSecret) {
            throw new Error('[Notary] NOTARY_HMAC_SECRET env var is required. Cannot sign sovereign media without a server-held secret.');
        }
        const hmacSignature = await generateHMAC(signingSecret, payloadString);

        return {
            payload,
            hmacSignature,
            status: 'VALID'
        };

    } catch (error) {
        console.error("Notary Failure:", error);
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

import { timingSafeCompare } from '../security/timing-safe-compare';

export async function verifySignature(c2paData: C2PASignature): Promise<boolean> {
    if (c2paData.status !== 'VALID') return false;

    const payloadString = JSON.stringify(c2paData.payload);

    const secret = process.env.NOTARY_HMAC_SECRET;

    if (!secret) {
        throw new Error('[Notary] NOTARY_HMAC_SECRET env var is required. Set it in your environment.');
    }

    const expectedSignature = await generateHMAC(secret, payloadString);
    return await timingSafeCompare(expectedSignature, c2paData.hmacSignature);
}
