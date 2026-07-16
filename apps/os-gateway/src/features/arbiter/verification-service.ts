import { getSupabaseServerAdmin } from '@/lib/supabase';

export interface VerificationResult {
    commercePreFlightOk: boolean;
    isGpsVerified: boolean;
    sessionTokenValid: boolean;
    fraudWarning: string | null;
}

export class VerificationService {
    /**
     * Verifies the authenticity of a scan request based on GPS, session tokens, and farmer profile.
     */
    static async verifyScanIntegrity(
        farmerId: string,
        lat?: number,
        lng?: number,
        sessionToken?: string,
        isLiveCapture: boolean = true
    ): Promise<VerificationResult> {
        let commercePreFlightOk = true;
        let isGpsVerified = true;
        let sessionTokenValid = true;
        let fraudWarning: string | null = null;

        if (farmerId === "unregistered") {
            return { commercePreFlightOk: false, isGpsVerified: false, sessionTokenValid: false, fraudWarning: "Unregistered farmer." };
        }

        try {
            const supabase = getSupabaseServerAdmin();
            const { data: farmer } = await supabase
                .from('farmers')
                .select('onboarding_completed, lat, lng, farm_size_acres')
                .eq('id', farmerId)
                .single();

            if (!farmer?.onboarding_completed) {
                commercePreFlightOk = false;
            }

            // 🛡️ GPS Bounding Box Check (Dynamic Radius)
            if (farmer?.lat == null || farmer?.lng == null || lat == null || lng == null || lat === 0 || lng === 0) {
                isGpsVerified = false;
                fraudWarning = "GPS mismatch: Missing or invalid GPS data for verification.";
            } else {
                const latDiff = Math.abs(farmer.lat - lat);
                const lngDiff = Math.abs(farmer.lng - lng);
                
                // 0.01 degrees is ~1.1km. 
                // We scale this if the farm is larger than 200 acres.
                const acres = (farmer as any).farm_size_acres || 1.0;
                const dynamicBuffer = acres > 200 ? Math.sqrt(acres / 200) * 0.01 : 0.01;

                if (latDiff > dynamicBuffer || lngDiff > dynamicBuffer) {
                    isGpsVerified = false;
                    fraudWarning = "GPS mismatch: Scan location is outside the registered farm boundary.";
                }
            }

            // 🛡️ Live Capture Enforcement
            if (!isLiveCapture) {
                fraudWarning = (fraudWarning ? fraudWarning + " " : "") + "Gallery upload detected: Verification requires a live field scan.";
            }

            // 🛡️ Atomic Session Verification
            if (sessionToken) {
                const { data: res, error: rpcErr } = await supabase.rpc('consume_scan_session', { 
                    p_session_token: sessionToken 
                });

                if (rpcErr || !res || !res.success) {
                    sessionTokenValid = false;
                    const error = res?.error || 'INVALID';
                    
                    let sessionMsg = "";
                    if (error === 'NOT_FOUND') {
                        sessionMsg = "Invalid session: Scan session token not recognized.";
                    } else if (error === 'EXPIRED') {
                        sessionMsg = "Expired session: Verification window closed.";
                    } else if (error === 'ALREADY_USED') {
                        sessionMsg = "Replay detected: This session token has already been consumed.";
                    } else {
                        sessionMsg = "Session verification failed: Access denied.";
                    }
                    
                    fraudWarning = (fraudWarning ? fraudWarning + " " : "") + sessionMsg;
                    isGpsVerified = false;
                }
            } else {
                fraudWarning = (fraudWarning ? fraudWarning + " " : "") + "Unsigned session: Proceeding with unverified session context.";
            }

        } catch (e) {
            console.warn('[VerificationService] Verification failed.', e);
            // Default to fail-safe if DB is down or other error
            commercePreFlightOk = false;
            isGpsVerified = false;
        }

        return {
            commercePreFlightOk,
            isGpsVerified,
            sessionTokenValid,
            fraudWarning
        };
    }
}
