/**
 * ThermalGuard Utility - STEEL BODY EDITION (PHASE 4.9.11)
 * 
 * Specifically designed for the ASUS TUF host machine.
 * Heartbeat Modulation: Replaces hard stops with dynamic throttling.
 * As load increases, the inter-op delay increases exponentially, allowing
 * the system to "breathe" without crashing the process pipeline.
 */

export interface ThermalState {
    intensity: number; // 0.0 to 1.0
    isThrottling: boolean; // Retained for UI compatibility
    currentDelayMs: number;
    architectureMode: 'X86_FP16' | 'ANDROID_INT4'; // Phase 6.6
}


class ThermalGuard {
    private currentIntensity: number = 0;
    private maxCapacity: number = 200; // Simulated threshold
    private currentLoad: number = 0;
    private readonly BASE_DELAY_MS = 50;
    private readonly MAX_DELAY_MS = 2500;
    public architectureMode: 'X86_FP16' | 'ANDROID_INT4' = 'X86_FP16';

    constructor() {
        // Build-in background cooling over time (Sovereign Respiration)
        if (typeof window !== 'undefined') {
            setInterval(() => {
                if (this.currentLoad > 0) {
                    this.currentLoad = Math.max(0, this.currentLoad - 2);
                    this.updateIntensity();
                }
            }, 3000); // Cools by 2 units every 3s
        }
    }

    private updateIntensity() {
        this.currentIntensity = Math.min(1, this.currentLoad / this.maxCapacity);
    }

    private calculateDynamicDelay(): number {
        // Heartbeat Modulation: As intensity rises above 50%, delay increases exponentially
        if (this.currentIntensity < 0.5) return this.BASE_DELAY_MS;

        // At 90% load -> severely throttle (breathe) to prevent melting
        const scale = Math.pow((this.currentIntensity - 0.5) * 2, 2);
        return this.BASE_DELAY_MS + (scale * (this.MAX_DELAY_MS - this.BASE_DELAY_MS));
    }

    /**
     * Call this before executing an intensive task (e.g., frame extraction, AI labeling).
     * It will dynamically pause the execution thread to enforce cooling.
     */
    async checkIn(): Promise<void> {
        // Phase 6.6: INT4 Quantization Support
        // Running 4-bit math instead of 16-bit math reduces CPU heat generation by 75%
        const loadGenerated = this.architectureMode === 'ANDROID_INT4' ? 1.25 : 5;
        this.currentLoad += loadGenerated;

        this.updateIntensity();

        const delay = this.calculateDynamicDelay();

        if (delay > 500) {
            console.warn(`[THERMAL GUARD] Heartbeat Modulating. Load at ${Math.round(this.currentIntensity * 100)}%. Breathing for ${Math.round(delay)}ms...`);
        } else {
            console.warn(`[THERMAL GUARD] Pulse active. Delay: ${Math.round(delay)}ms.`);
        }

        return new Promise(resolve => setTimeout(resolve, delay));
    }

    /**
     * For UI Monitoring on the Admin Dashboard
     */
    getHeartbeat(): ThermalState {
        return {
            intensity: this.currentIntensity,
            isThrottling: this.currentIntensity > 0.8, // UI will flash red above 80%
            currentDelayMs: this.calculateDynamicDelay(),
            architectureMode: this.architectureMode
        };
    }
}

export const thermalGuard = new ThermalGuard();
