/**
 * PHASE 4.9.2: HERO-SHOT DETECTOR
 * Identifies 'Famous' moments in live streams for viral automation.
 */

export interface HeroShot {
    timestamp: number;
    score: number;
    reason: string;
}

export class HeroShotDetector {
    private candidates: HeroShot[] = [];

    /**
     * Evaluates the current state of a stream to identify potential 'Hero' moments.
     */
    public evaluateMoment(timestamp: number, vitalityScore: number, viewerCount: number): void {
        let heroScore = 0;
        let reason = "";

        // Logic 1: Supreme Vitality Peak
        if (vitalityScore >= 9.5) {
            heroScore += 50;
            reason = "Supreme Vitality detected.";
        }

        // Logic 2: Engagement Spike
        if (viewerCount > 50) {
            heroScore += 30;
            reason = reason ? `${reason} High engagement.` : "High engagement.";
        }

        if (heroScore >= 50) {
            console.warn(`✨ [Hero-Shot] Moment identified at ${timestamp}s: ${reason}`);
            this.candidates.push({ timestamp, score: heroScore, reason });
        }
    }

    /**
     * Returns the top 'Famous' shots for social media relay.
     */
    public getTopShots(limit: number = 10): HeroShot[] {
        return this.candidates
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);
    }

    public clear(): void {
        this.candidates = [];
    }
}

export const heroShotDetector = new HeroShotDetector();
