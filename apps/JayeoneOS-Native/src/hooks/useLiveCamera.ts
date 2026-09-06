import { useState, useEffect, useCallback, useRef } from 'react';
import * as idb from 'idb-keyval';
import { secureGet, FARMER_ID_KEY } from '../lib/secure-storage';
import { HarvestPayload } from '@jayeone/shared-logic';
import { useCaptureFlow } from './useCaptureFlow';
import { useVaultSync } from './useVaultSync';
import { useArbiterClient } from './useArbiterClient';
import { compressImage } from '../lib/image-optimization';
import { useCameraUI } from './useCameraUI';
import { useFieldFeedback } from './useFieldFeedback';
import { useProduceListing } from './useProduceListing';

export function useLiveCamera() {
    const [ghostImage, setGhostImage] = useState<string | null>(null);
    const [sessionToken, setSessionToken] = useState<string | null>(null);
    const [vaultContents, setVaultContents] = useState<HarvestPayload[]>([]);
    const [farmerId, setFarmerId] = useState<string | null>(null);
    const [isVaultOpen, setIsVaultOpen] = useState(false);
    const [isWisdomOpen, setIsWisdomOpen] = useState(false);
    const [isSecondaryOpen, setIsSecondaryOpen] = useState(false);
    const [secondaryQuestions, setSecondaryQuestions] = useState<string[]>([]);
    const [secondaryAnswers, setSecondaryAnswers] = useState<Record<string, string>>({});
    const [pendingItem, setPendingItem] = useState<HarvestPayload | null>(null);

    const isRecordingVideoRef = useRef(false);
    const videoIntervalRef = useRef<number | null>(null);

    const { requestPermissions, capturePhoto, getCurrentLocation } = useCaptureFlow();
    const { syncVault, addToVault } = useVaultSync();
    const { runAnalysis, requestSession } = useArbiterClient();

    const {
        hasPermission, setHasPermission,
        captureMode, setCaptureMode,
        captureStep, setCaptureStep,
        capturedImages, setCapturedImages,
        isRecordingVideo, setIsRecordingVideo,
        videoCountdown, setVideoCountdown,
        appMode, setAppMode,
        currentCrop, setCurrentCrop,
        selectedAction, setSelectedAction,
        currentLanguage, setCurrentLanguage,
        selectedPpe, setSelectedPpe
    } = useCameraUI();

    const {
        resultPanel, setResultPanel,
        lastScanId, setLastScanId,
        speakText, handleFeedback: rawHandleFeedback
    } = useFieldFeedback();

    const {
        showListingPortal, setShowListingPortal,
        listingPrice, setListingPrice,
        listingQuantity, setListingQuantity,
        listingNotes, setListingNotes,
        listingUnit, setListingUnit,
        handleListProduct: rawHandleListProduct
    } = useProduceListing();

    const handleFeedback = useCallback((helpful: boolean) => {
        rawHandleFeedback(helpful, lastScanId);
    }, [lastScanId, rawHandleFeedback]);

    const handleListFromVault = useCallback((item: HarvestPayload) => {
        setCurrentCrop(item.cropName);
        // item.id is a local device UUID — it does not exist in arbiter_decisions.
        // Only use an Arbiter decision ID if the sync hook stored one in metadata.
        const arbiterDecisionId = (item.metadata as any)?.arbiter_decision_id ?? null;
        setLastScanId(arbiterDecisionId);
        setListingNotes(item.notes || '');
        setShowListingPortal(true);
    }, [setCurrentCrop, setLastScanId, setListingNotes, setShowListingPortal]);

    const loadGhostFromVault = useCallback(async (crop: string) => {
        try {
            const historicalData: HarvestPayload[] = await idb.get('jayeone_vault') || [];
            setVaultContents(historicalData);
            const cropHistory = historicalData.filter(h => h.cropName === crop);
            if (cropHistory.length > 0) {
                cropHistory.sort((a, b) => b.timestamp - a.timestamp);
                const lastImage = cropHistory[0].images[0];
                setGhostImage(`data:image/jpeg;base64,${lastImage}`);
            } else {
                setGhostImage(null);
            }
        } catch (e) {
            console.error("Vault read failed", e);
        }
    }, []);

    const handleAnalysis = useCallback(async (item: HarvestPayload, prevAnswers?: Record<string, string>) => {
        if (!navigator.onLine) {
            setResultPanel({
                isVisible: true,
                type: 'loading',
                title: 'Offline Mode',
                message: 'No network detected. Running local brain simulation...'
            });
            const { identifyDisease } = await import('../lib/disease-detection');
            const result = await identifyDisease(item.images, item.lat, item.lng, item.notes);
            setResultPanel({
                isVisible: true,
                type: 'local',
                title: 'Offline Vault',
                message: 'Jayeone OS is operating in storage-only mode.',
                diagnosis: result.disease_name,
                remedy: result.remedy
            });
            return { synced: true, arbiterDecisionId: null };
        }

        setResultPanel({
            isVisible: true,
            type: 'loading',
            title: prevAnswers ? 'Submitting Details' : 'Connecting',
            message: prevAnswers ? "Submitting Secondary Inspection..." : "Securing Safety Pipeline: Connecting to Jayeone Arbiter..."
        });

        if (appMode === 'LISTING') {
            setResultPanel({
                isVisible: true,
                type: 'success',
                title: 'Produce Ready to List',
                message: `Snap taken for ${item.cropName}. Set your price below.`
            });
            setShowListingPortal(true);
            return { synced: true, arbiterDecisionId: null };
        }

        const result = await runAnalysis(item, farmerId, currentLanguage, selectedPpe, prevAnswers);

        if (result.isSecondaryRequired) {
            setSecondaryQuestions(result.secondaryQuestions || []);
            setSecondaryAnswers({});
            setPendingItem(item);
            setIsSecondaryOpen(true);
            return { synced: false };
        }

        if (result.success && result.data) {
            const { data } = result;
            setIsSecondaryOpen(false);
            if (data.id) setLastScanId(data.id);
            setResultPanel({
                isVisible: true,
                type: 'success',
                title: 'Analysis Verified',
                message: data.farmer_message || "Analysis complete.",
                diagnosis: data.final_diagnosis || "Under Analysis",
                ruleStatus: data.rule_engine_status || "UNVERIFIED",
                intervention: data.intervention ? `REMEDY: ${data.intervention.formulation_ref}` : "",
                onFeedback: handleFeedback,
                acousticNote: data.acoustic_note,
                trustEnvelope: {
                    safe_for_listing: data.safe_for_listing || false,
                    farmer_friendly_rejection: data.farmer_friendly_rejection,
                    confidence: data.confidence,
                    market_grade: data.market_grade,
                    recovery_steps: data.recheck_schedule ? `Action: ${data.recheck_schedule.trigger}. Re-scan in ${data.recheck_schedule.hours} hours.` : null
                }
            });
            speakText(data.farmer_message || "", currentLanguage);
            if (data.rule_engine_status === 'SAFE' || data.status === 'MONITOR') {
                setShowListingPortal(true);
            }
            // Return the arbiter decision ID so VaultSyncEngine can persist it
            return { synced: true, arbiterDecisionId: data.id ?? null };
        } else {
            setResultPanel({
                isVisible: true,
                type: 'error',
                title: result.error?.includes('Network') ? 'Network Error' : 'Pipeline Error',
                message: result.error || 'The safety arbiter rejected the request.'
            });
            return { synced: false };
        }
    }, [farmerId, currentLanguage, selectedPpe, appMode, speakText, runAnalysis, handleFeedback, setLastScanId, setResultPanel, setShowListingPortal]);

    const handleVaultSync = useCallback(async () => {
        await syncVault(handleAnalysis, setVaultContents);
    }, [handleAnalysis, syncVault]);

    const handleClearSynced = useCallback(async () => {
        try {
            const historicalData: HarvestPayload[] = await idb.get('jayeone_vault') || [];
            const remaining = historicalData.filter(h => h.status !== 'synced');
            await idb.set('jayeone_vault', remaining);
            setVaultContents(remaining);
            setResultPanel({
                isVisible: true,
                type: 'success',
                title: 'Storage Optimized',
                message: `Removed ${historicalData.length - remaining.length} synced records from local storage.`
            });
        } catch (e) {
            console.error("Cleanup failed", e);
        }
    }, [setResultPanel]);

    const handleCapture = async () => {
        try {
            let currentSession = sessionToken;
            if (captureStep === 0 && farmerId) {
                setResultPanel({ isVisible: true, type: 'loading', title: 'Authenticating', message: 'Establishing secure field session...' });
                const token = await requestSession(farmerId);
                if (!token) {
                    setResultPanel({ isVisible: true, type: 'error', title: 'Security Fault', message: 'Could not establish secure session. Please check connection.' });
                    return;
                }
                setSessionToken(token);
                currentSession = token;
                setResultPanel({ isVisible: false, type: 'info', title: '', message: '' });
            }

            const rawBase64 = await capturePhoto();
            if (!rawBase64) return;
            const { dataUrl: base64 } = await compressImage(rawBase64);
            const nextImages = [...capturedImages, base64];
            setCapturedImages(nextImages);

            if (captureStep < 4) {
                setCaptureStep(captureStep + 1);
                return;
            }

            setCaptureStep(0);
            const location = await getCurrentLocation();
            const payload: HarvestPayload = {
                id: crypto.randomUUID(),
                timestamp: Date.now(),
                images: nextImages,
                notes: selectedAction ? `Action: ${selectedAction}` : "Multi-Photo Scan",
                actionTag: selectedAction,
                lat: location.lat,
                lng: location.lng,
                cropName: currentCrop,
                status: 'captured',
                is_live_capture: true,
                metadata: { session_token: currentSession }
            };

            await addToVault(payload, setVaultContents);
            setResultPanel({
                isVisible: true,
                type: 'success',
                title: 'Photos Captured',
                message: '4 Photos Saved Natively. Finalizing analysis...'
            });
            setCapturedImages([]);
            handleAnalysis(payload);
        } catch (error) {
            console.error("Capture sequence failed:", error);
            setCaptureStep(0);
            setCapturedImages([]);
        }
    };

    const toggleVideoCapture = useCallback(async function toggleVideoCapture() {
        const now = Date.now();
        if (isRecordingVideoRef.current) {
            if (videoIntervalRef.current) {
                clearInterval(videoIntervalRef.current);
                videoIntervalRef.current = null;
            }
            isRecordingVideoRef.current = false;
            setIsRecordingVideo(false);
            setVideoCountdown(15);
            setResultPanel({
                isVisible: true,
                type: 'success',
                title: 'Video Captured',
                message: 'Video securely saved. Extracting frames for Arbiter...'
            });
            const location = await getCurrentLocation();
            handleAnalysis({ 
                id: crypto.randomUUID(), 
                timestamp: now, 
                images: [capturedImages[0] || ""], 
                notes: "Video Scan", 
                actionTag: "🎥 Video Scan", 
                lat: location.lat, 
                lng: location.lng, 
                cropName: currentCrop, 
                status: 'captured',
                is_live_capture: true
            });
        } else {
            isRecordingVideoRef.current = true;
            setIsRecordingVideo(true);
            setCaptureStep(0);
            let timer = 15;
            const interval = window.setInterval(() => {
                timer--;
                setVideoCountdown(timer);
                if (timer <= 0) {
                    clearInterval(interval);
                    videoIntervalRef.current = null;
                    if (isRecordingVideoRef.current) toggleVideoCapture();
                }
            }, 1000);
            videoIntervalRef.current = interval;
        }
    }, [capturedImages, currentCrop, handleAnalysis, setCaptureStep, setIsRecordingVideo, setResultPanel, setVideoCountdown, getCurrentLocation]);

    const handleListProduct = useCallback(() => {
        rawHandleListProduct(
            farmerId,
            listingPrice,
            listingQuantity,
            listingNotes,
            currentCrop,
            capturedImages,
            lastScanId,
            currentLanguage,
            setResultPanel,
            speakText
        );
    }, [farmerId, listingPrice, listingQuantity, listingNotes, currentCrop, capturedImages, lastScanId, currentLanguage, rawHandleListProduct, setResultPanel, speakText]);

    useEffect(() => {
        const boot = async () => {
            const granted = await requestPermissions();
            setHasPermission(granted);
            // 🔐 Round 10 (F7): read from the secure vault like every other
            // post-M-2 consumer. The legacy Preferences key is no longer written,
            // so this was always null -> "Farmer Identity Missing" for fresh logins.
            const fid = await secureGet(FARMER_ID_KEY);
            setFarmerId(fid);
        };
        boot();
    }, [requestPermissions, setHasPermission]);

    useEffect(() => {
        loadGhostFromVault(currentCrop);
    }, [currentCrop, loadGhostFromVault]);

    // Enterprise Sync moved to useNetworkSync hook in LiveCameraFeed


    return {
        state: {
            hasPermission, ghostImage, currentLanguage, captureMode, isRecordingVideo, currentCrop,
            selectedAction, appMode, showListingPortal, listingPrice, listingQuantity, listingNotes, listingUnit, isVaultOpen, isWisdomOpen,
            vaultContents, selectedPpe, isSecondaryOpen, secondaryQuestions, secondaryAnswers,
            pendingItem, captureStep, capturedImages, videoCountdown, resultPanel
        },
        actions: {
            setCurrentLanguage, setCaptureMode, setCurrentCrop, setSelectedAction, setAppMode,
            setShowListingPortal, setListingPrice, setListingQuantity, setListingNotes, setListingUnit, setIsVaultOpen, setIsWisdomOpen, setSelectedPpe,
            setIsSecondaryOpen, setSecondaryAnswers, handleCapture, toggleVideoCapture, handleListProduct,
            handleListFromVault, handleAnalysis, handleVaultSync, handleClearSynced, setResultPanel
        }
    };
}
