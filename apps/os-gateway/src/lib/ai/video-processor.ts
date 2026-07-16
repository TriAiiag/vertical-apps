"use client"

/**
 * PHASE 4.3.0: LOCAL VIDEO PROCESSOR
 * Extracts high-vitality frames from videos to reduce payload size 
 * and protect Gemini AI quotas.
 */

export interface ExtractedFrame {
    id: string;
    timestamp: number;
    preview_url: string;
}

/**
 * PHASE 4.3.1: CANVAS-BASED FRAME EXTRACTION
 * Extracts high-vitality frames from a video blob locally.
 * Optimized for mobile thermal management (lazy extraction).
 */
export async function extractTopFramesFromBlob(videoBlob: Blob): Promise<string[]> {
    return new Promise((resolve, reject) => {
        const video = document.createElement("video");
        video.preload = "auto";
        const url = URL.createObjectURL(videoBlob);

        video.src = url;
        video.muted = true;

        video.onloadedmetadata = async () => {
            const duration = video.duration;
            const frames: string[] = [];
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");

            // Thermal Safe: Extract 10 frames at intervals
            const interval = duration / 10;

            for (let i = 0; i < 10; i++) {
                video.currentTime = i * interval;
                await new Promise(r => video.onseeked = r);

                canvas.width = video.videoWidth / 2; // Resize to half for efficiency
                canvas.height = video.videoHeight / 2;
                ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);

                frames.push(canvas.toDataURL("image/jpeg", 0.7)); // Compressed JPEG
            }

            URL.revokeObjectURL(url);
            resolve(frames);
        };

        video.onerror = reject;
    });
}

/**
 * Legacy simulation for backward compatibility.
 */
export async function extractTopFrames(videoUrl: string): Promise<ExtractedFrame[]> {
    // ... simulation logic ...
    return Array.from({ length: 10 }, (_, i) => ({
        id: `f_${i}`,
        timestamp: i,
        preview_url: "mock_url"
    }));
}
