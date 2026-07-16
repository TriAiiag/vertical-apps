import { useCallback } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';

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

    const getCurrentLocation = useCallback(async () => {
        try {
            const position = await Geolocation.getCurrentPosition();
            return {
                lat: position.coords.latitude,
                lng: position.coords.longitude
            };
        } catch (e) {
            console.error("Location capture failed", e);
            throw new Error("GPS_UNAVAILABLE");
        }
    }, []);

    return { requestPermissions, capturePhoto, getCurrentLocation };
}
