import { useState, useCallback } from 'react';
import { fetchWithRetry } from '../lib/fetchWithRetry';
import { secureGet, TOKEN_KEY } from '../lib/secure-storage';

export interface ResultState {
    isVisible: boolean;
    type: 'success' | 'error' | 'loading' | 'local' | 'info';
    title: string;
    message: string;
    diagnosis?: string;
    remedy?: string;
    ruleStatus?: string;
    intervention?: string;
    onFeedback?: (helpful: boolean) => void;
    acousticNote?: string;
    trustEnvelope?: {
        safe_for_listing: boolean;
        farmer_friendly_rejection?: string | null;
        confidence: number;
        market_grade?: 'A' | 'B' | 'C' | null;
        recovery_steps?: string | null;
    };
    reviewStatus?: string | null;
}

export function useFieldFeedback() {
    const [resultPanel, setResultPanel] = useState<ResultState>({
        isVisible: false,
        type: 'info',
        title: '',
        message: ''
    });
    const [lastScanId, setLastScanId] = useState<string | null>(null);

    const speakText = useCallback(async (text: string, lang: string) => {
        console.log(`[Bhashini Stub] Synthesizing ${lang}: ${text}`);
        // TODO: Integrate actual Bhashini TTS endpoint
    }, []);

    const handleFeedback = useCallback(async (helpful: boolean, scanId: string | null) => {
        if (!scanId) return;

        // r133 (#103): the old code showed "Thank you!" BEFORE the request
        // and sent it unauthenticated to a route that never existed — a
        // guaranteed silent 404 with a fake confirmation. The route is real
        // now (withFarmerAuth) and the message reflects the actual result.
        try {
            const token = await secureGet(TOKEN_KEY);
            const res = await fetchWithRetry(`${import.meta.env.VITE_GATEWAY_URL}/api/scouts/feedback`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {})
                },
                body: JSON.stringify({ scan_id: scanId, helpful })
            });
            if (!res.ok) throw new Error(`feedback sync HTTP ${res.status}`);
            setResultPanel((prev) => ({
                ...prev,
                message: helpful ? "Thank you! Your feedback helps Jayeone learn." : "Thank you. We will use this scan to improve our accuracy.",
            }));
        } catch (e) {
            console.warn("Feedback sync failed", e);
            setResultPanel((prev) => ({
                ...prev,
                message: "Feedback could not be sent right now. Please try again later.",
            }));
        }
    }, []);

    return {
        resultPanel, setResultPanel,
        lastScanId, setLastScanId,
        speakText, handleFeedback
    };
}
