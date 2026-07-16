import { useState } from 'react';

export function useCameraUI() {
    const [hasPermission, setHasPermission] = useState<boolean | null>(null);
    const [captureMode, setCaptureMode] = useState<'photo' | 'video'>('photo');
    const [captureStep, setCaptureStep] = useState(0);
    const [capturedImages, setCapturedImages] = useState<string[]>([]);
    const [isRecordingVideo, setIsRecordingVideo] = useState(false);
    const [videoCountdown, setVideoCountdown] = useState(15);
    const [appMode, setAppMode] = useState<'DIAGNOSTIC' | 'LISTING'>('DIAGNOSTIC');
    const [currentCrop, setCurrentCrop] = useState("Tomato_Sector_A");
    const [selectedAction, setSelectedAction] = useState("📷 Routine Scan");
    const [currentLanguage, setCurrentLanguage] = useState("te-IN");
    const [selectedPpe, setSelectedPpe] = useState('basic_gloves');

    return {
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
    };
}
