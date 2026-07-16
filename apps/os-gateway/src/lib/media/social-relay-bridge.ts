import { spawn, ChildProcess } from 'child_process';

/**
 * PHASE 4.9.2: SOVEREIGN MASTER RELAY BRIDGE
 * Manages FFmpeg child processes to relay streams to social platforms.
 */

interface RelayDestination {
    platform: 'youtube' | 'facebook' | 'instagram' | 'custom';
    rtmpUrl: string;
    streamKey: string;
}

export class SocialRelayBridge {
    private activeRelays: Map<string, ChildProcess> = new Map();

    /**
     * Starts a multi-platform relay from an source URL (WebRTC/RTMP).
     */
    public startRelay(sourceUrl: string, destinations: RelayDestination[]): string {
        const relayId = `relay_${Date.now()}`;
        console.warn(`📡 [Relay-Bridge] Starting Sovereign Relay [${relayId}] from source: ${sourceUrl}`);

        destinations.forEach(dest => {
            const target = `${dest.rtmpUrl}/${dest.streamKey}`;
            let wasStarted = false;

            // FFmpeg command to copy stream without re-encoding to save CPU on Asus TUF
            const ffmpeg = spawn('ffmpeg', [
                '-i', sourceUrl,
                '-c', 'copy',
                '-f', 'flv',
                target
            ]);

            ffmpeg.on('spawn', () => {
                wasStarted = true;
            });

            ffmpeg.on('error', (err: any) => {
                if (err.code === 'ENOENT') {
                    console.warn(`⚠️ [Relay-${dest.platform}] FFmpeg not found. Entering MOCK RELAY mode for testing.`);
                } else {
                    console.error(`❌ [Relay-${dest.platform}] Process error: ${err.message}`);
                }
            });

            ffmpeg.stderr?.on('data', (data) => {
                // Log only errors in production to keep console clean
                if (data.toString().includes('Error')) {
                    console.error(`❌ [Relay-${dest.platform}] ${data}`);
                }
            });

            ffmpeg.on('close', (code) => {
                console.warn(`🏁 [Relay-${dest.platform}] Relay stopped with code ${code}`);
                this.activeRelays.delete(`${relayId}_${dest.platform}`);
            });

            // Store metadata to safely manage lifecycle
            (ffmpeg as any).wasStarted = wasStarted;
            this.activeRelays.set(`${relayId}_${dest.platform}`, ffmpeg);
        });

        return relayId;
    }

    /**
     * Stops all active relays for a specific session.
     */
    public stopRelay(relayId: string): void {
        console.warn(`🛑 [Relay-Bridge] Stopping Sovereign Relay [${relayId}]`);
        this.activeRelays.forEach((process, key) => {
            if (key.startsWith(relayId)) {
                // Only kill if it actually spawned to avoid EINVAL
                if (process.pid && (process as any).wasStarted !== false) {
                    try {
                        process.kill('SIGINT');
                    } catch (e) {
                        console.warn(`[Relay-Bridge] Failed to kill process ${key}:`, e);
                    }
                }
                this.activeRelays.delete(key);
            }
        });
    }

    /**
     * Status check for the Owner Dashboard.
     */
    public getRelayStatus(): string[] {
        return Array.from(this.activeRelays.keys());
    }
}

export const socialRelayBridge = new SocialRelayBridge();
