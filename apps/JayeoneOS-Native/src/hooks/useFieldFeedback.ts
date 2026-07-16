import { useState, useCallback } from 'react';
import { fetchWithRetry } from '../lib/fetchWithRetry';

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

    const speakText = useCallback((text: string, lang: string) => {
        if (!window.speechSynthesis) return;
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        utterance.rate = 0.9;
        window.speechSynthesis.speak(utterance);
    }, []);

    const handleFeedback = useCallback(async (helpful: boolean, scanId: string | null) => {
        if (!scanId) return;
        
        setResultPanel((prev) => ({
            ...prev,
            message: helpful ? "Thank you! Your feedback helps Jayeone learn." : "Thank you. We will use this scan to improve our accuracy.",
        }));

        try {
            await fetchWithRetry(`${import.meta.env.VITE_GATEWAY_URL}/api/scouts/feedback`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ scan_id: scanId, helpful })
            });
        } catch (e) {
            console.warn("Feedback sync failed", e);
        }
    }, []);

    return {
        resultPanel, setResultPanel,
        lastScanId, setLastScanId,
        speakText, handleFeedback
    };
}
