/**
 * PHASE 4.6.0: SURGICAL RETICLE (MEDIAPIPE GPU PIPELINE)
 * Implements real-time object detection for ecological diagnostics.
 */

import { ObjectDetector, FilesetResolver } from "@mediapipe/tasks-vision";

export interface DetectionResult {
    boundingBox: { originX: number, originY: number, width: number, height: number };
    label: string;
    confidence: number;
}

export class MediaPipeProcessor {
    private detector: ObjectDetector | null = null;

    async initialize() {
        console.warn("🔬 [MediaPipe] Initializing GPU Pipeline...");
        const vision = await FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.33/wasm"
        );

        this.detector = await ObjectDetector.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath: "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
                delegate: "GPU" // Enforce GPU for 30 FPS targeting
            },
            scoreThreshold: 0.5,
            runningMode: "VIDEO"
        });
        console.warn("✅ [MediaPipe] Surgical Reticle Engine Ready.");
    }

    detect(videoElement: HTMLVideoElement, timestamp: number): DetectionResult[] {
        if (!this.detector) return [];

        const result = this.detector.detectForVideo(videoElement, timestamp);

        // Map MediaPipe results to Jayeone DetectionResult
        return result.detections.map((det: any) => ({
            boundingBox: {
                originX: det.boundingBox?.originX || 0,
                originY: det.boundingBox?.originY || 0,
                width: det.boundingBox?.width || 0,
                height: det.boundingBox?.height || 0
            },
            label: det.categories[0].categoryName,
            confidence: det.categories[0].score
        }));
    }
}

export const mediaPipeInstance = new MediaPipeProcessor();
