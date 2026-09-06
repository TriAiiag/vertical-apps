import { useCallback } from 'react';
import { HarvestPayload, ArbiterRequest, ArbiterResponse } from '@jayeone/shared-logic';
import { fetchWithRetry } from '../lib/fetchWithRetry';
import { secureGet, TOKEN_KEY } from '../lib/secure-storage'; // 🔐 P0-M2 seam fix (Phase-6 audit)

export interface ArbiterResult {
    success: boolean;
    data?: ArbiterResponse;
    error?: string;
    isSecondaryRequired?: boolean;
    secondaryQuestions?: string[];
}

export function useArbiterClient() {
    const runAnalysis = useCallback(async (
        item: HarvestPayload,
        farmerId: string | null,
        currentLanguage: string,
        selectedPpe: string,
        secondaryAnswers?: Record<string, string>
    ): Promise<ArbiterResult> => {
        const correlationId = `native_${Math.random().toString(36).substring(2, 11)}`;
        
        // 🛡️ IMAGE SIZE VALIDATION (5MB limit)
        const MAX_BYTES = 5 * 1024 * 1024;
        if (item.images && item.images.length > 0) {
            const totalSize = item.images.reduce((acc, img) => acc + (img.length * 0.75), 0); // Approx base64 to byte conversion
            if (totalSize > MAX_BYTES) {
                return {
                    success: false,
                    error: "Images are too large (Max 5MB). Please adjust camera resolution."
                };
            }
        }

        try {
                const requestBody: ArbiterRequest = secondaryAnswers ? {
                    flow_type: 'SECONDARY',
                    sync_id: item.id,
                    secondary_answers: secondaryAnswers,
                    crop_name: item.cropName,
                    farmer_profile: {
                        farmer_id: farmerId ?? "unregistered",
                        language: currentLanguage,
                        ppe_availability: selectedPpe,
                        market: 'IN_smallholder'
                    }
                } : {
                    flow_type: 'VISION',
                    sync_id: item.id,
                    images: item.images,
                    lat: item.lat,
                    lng: item.lng,
                    crop_name: item.cropName,
                    is_live_capture: item.is_live_capture,
                    session_token: item.metadata?.session_token,
                    farmer_profile: {
                        farmer_id: farmerId ?? "unregistered",
                        language: currentLanguage,
                        ppe_availability: selectedPpe,
                        market: 'IN_smallholder'
                    },
                    whisper_note: item.whisper_note
                };

                const token = await secureGet(TOKEN_KEY); // 🔐 P0-M2: vault read (was localStorage — wiped by M-2 migration)
                const response = await fetchWithRetry(`${import.meta.env.VITE_GATEWAY_URL}/api/arbiter`, {
                    method: 'POST',
                    headers: { 
                        'Content-Type': 'application/json',
                        'x-correlation-id': correlationId,
                        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                    },
                    body: JSON.stringify(requestBody)
                });

            if (response.status === 202) {
                const data = await response.json();
                return {
                    success: false,
                    isSecondaryRequired: true,
                    secondaryQuestions: data.secondary_questions || []
                };
            }

            if (response.ok) {
                const data = await response.json();
                return {
                    success: true,
                    data
                };
            } else {
                let err: any = {};
                try {
                    err = await response.json();
                } catch {
                    err = { error: `Request failed (${response.status})` };
                }
                return {
                    success: false,
                    error: err.error || 'The safety arbiter rejected the request.'
                };
            }
        } catch (e) {
            console.error("Arbiter connection failed", e);
            return {
                success: false,
                error: "Could not reach the Jayeone OS Gateway."
            };
        }
    }, []);

    const requestSession = useCallback(async (farmerId: string): Promise<string | null> => {
        try {
            const token = await secureGet(TOKEN_KEY); // 🔐 P0-M2: vault read (was localStorage — wiped by M-2 migration)
            const response = await fetchWithRetry(`${import.meta.env.VITE_GATEWAY_URL}/api/arbiter/session`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                },
                body: JSON.stringify({ farmer_id: farmerId })
            });

            if (response.ok) {
                const data = await response.json();
                return data.session_token;
            }
            return null;
        } catch (e) {
            console.error("Session request failed", e);
            return null;
        }
    }, []);

    return { runAnalysis, requestSession };
}
