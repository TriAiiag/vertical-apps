"use client"

/**
 * PHASE 4.6.0: SCALING WATCHDOG
 * Monitors hardware limits and processing queues to trigger cloud-bursting.
 */

export interface SystemHealth {
    queueDepth: number;
    thermalLoad: number; // Celsius
    storageAvailable: number; // GB
    status: 'OPTIMAL' | 'WARN' | 'CRITICAL';
    message: string;
}

export function getSystemHealth(): SystemHealth {
    // In a production PWA, some of these would be estimated or pulled from a local agent
    // Simulation logic for the Asus TUF status:
    const queueDepth = 3; // Mocked active farmers processing
    const thermalLoad = 72; // Average under load
    const storageAvailable = 142; // GB

    let status: SystemHealth['status'] = 'OPTIMAL';
    let message = "System running stable on Asus TUF.";

    if (queueDepth > 5 || thermalLoad > 80 || storageAvailable < 50) {
        status = 'WARN';
        message = "Approaching hardware limits. Monitor closely.";
    }

    if (queueDepth > 10 || thermalLoad > 85 || storageAvailable < 20) {
        status = 'CRITICAL';
        message = "Scale-Out Triggered: Migrate to AWS G5 Instance immediately.";
    }

    return { queueDepth, thermalLoad, storageAvailable, status, message };
}

export const SCALE_OUT_THRESHOLD = {
    MAX_FARMERS: 10,
    MAX_TEMP: 85,
    MIN_STORAGE: 50
};
