import { useCallback } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';

export interface GPSLocation {
    lat: number;
    lng: number;
    accuracy: number;     // meters — caller can reject if > 100
    timestamp: number;    // from GPS chip, not Date.now()
}

export type GPSErrorType = 'PERMISSION_DENIED' | 'TIMEOUT' | 'POSITION_UNAVAILABLE' | 'UNKNOWN';

export class GPSError extends Error {
    type: GPSErrorType;
    constructor(type: GPSErrorType, message: string) {
        super(message);
        this.name = 'GPSError';
        this.type = type;
    }
}

// GPS error codes per W3C Geolocation API spec (used by Capacitor under the hood)
// https://developer.mozilla.org/en-US/docs/Web/API/GeolocationPositionError
const GPS_ERROR_PERMISSION_DENIED = 1;
const GPS_ERROR_POSITION_UNAVAILABLE = 2;
const GPS_ERROR_TIMEOUT = 3;

/**
 * useCaptureFlow — Camera + GPS capture hooks for the farmer app.
 *
 * 🔧 FEATURE #1 FIX: GPS now uses enableHighAccuracy, timeout, maximumAge: 0.
 * Previously called getCurrentPosition() with NO options → cell-tower triangulation
 * (500m error) on Android. Now requests high-accuracy GNSS (GPS + NavIC if available).
 *
 * Returns accuracy + timestamp so callers can reject bad fixes.
 * Error type differentiated so UI can show specific messages.
 */
export function useCaptureFlow() {
    const requestPermissions = useCallback(async () => {
        try {
            const camPerm = await Camera.requestPermissions();
            const geoPerm = await Geolocation.requestPermissions();
            return camPerm.camera === 'granted' && geoPerm.location === 'granted';
        } catch (e) {
            console.error("Permission request failed", e);
            return false;
        }
    }, []);

    const capturePhoto = useCallback(async () => {
        try {
            const photo = await Camera.getPhoto({
                quality: 90,
                allowEditing: false,
                resultType: CameraResultType.Base64,
                source: CameraSource.Camera
            });
            return photo.base64String || null;
        } catch (e) {
            console.error("Photo capture failed", e);
            return null;
        }
    }, []);

    const getCurrentLocation = useCallback(async (): Promise<GPSLocation> => {
        try {
            // 🔧 FEATURE #1 FIX: Add GPS options for high-accuracy capture.
            // Without these, Android defaults to cell-tower triangulation (~500m error).
            // With enableHighAccuracy: true, uses GNSS (GPS + GLONASS + NavIC if supported).
            // timeout: 15000ms — rural cold-start can take 30-60s, but 15s is the
            //   balance between accuracy and UX. If it fails, caller can retry.
            // maximumAge: 0 — never accept cached position. Trust-sensitive capture.
            const position = await Geolocation.getCurrentPosition({
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 0,
            });

            return {
                lat: position.coords.latitude,
                lng: position.coords.longitude,
                accuracy: position.coords.accuracy,
                timestamp: position.timestamp,
            };
        } catch (e: any) {
            // 🔧 FEATURE #1 FIX: Differentiate error types for better UX.
            // Previously all errors threw "GPS_UNAVAILABLE" — caller couldn't
            // distinguish "user denied permission" from "GPS hardware broken".
            const errorCode = e?.code;
            let errorType: GPSErrorType;

            switch (errorCode) {
                case GPS_ERROR_PERMISSION_DENIED:
                    errorType = 'PERMISSION_DENIED';
                    break;
                case GPS_ERROR_TIMEOUT:
                    errorType = 'TIMEOUT';
                    break;
                case GPS_ERROR_POSITION_UNAVAILABLE:
                    errorType = 'POSITION_UNAVAILABLE';
                    break;
                default:
                    errorType = 'UNKNOWN';
            }

            console.error(`[GPS] Capture failed: ${errorType}`, e);
            throw new GPSError(errorType, `GPS_${errorType}`);
        }
    }, []);

    return { requestPermissions, capturePhoto, getCurrentLocation };
}
