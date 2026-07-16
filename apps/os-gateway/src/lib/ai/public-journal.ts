/**
 * PHASE 4.9.1: PUBLIC JOURNAL UTILITY
 * Filters raw data into customer-friendly narratives.
 */

export interface JournalEntry {
    date: string;
    event: string;
    status: 'OPTIMAL' | 'RESTORING' | 'HARVESTED';
    narrative: string;
}

/**
 * Transforms raw logs into a Public Growth Journal.
 */
export function formatPublicJournal(rawLogs: any[]): JournalEntry[] {
    return rawLogs.map(log => {
        const date = new Date(log.created_at || Date.now()).toLocaleDateString();

        let event = "Standard Growth";
        let status: 'OPTIMAL' | 'RESTORING' | 'HARVESTED' = 'OPTIMAL';
        let narrative = "The crops are developing under sovereign AI care.";

        if (log.remedy) {
            event = "Natural Protection Applied";
            status = 'RESTORING';
            narrative = `Soil health was balanced using a natural ${log.remedy} solution. Vitality restored.`;
        } else if (log.vitality_score > 9) {
            event = "Supreme Vitality Peak";
            status = 'OPTIMAL';
            narrative = "The ecosystem has reached a Supreme Vitality peak. Master-Verified purity achieved.";
        } else if (log.is_harvested) {
            event = "The Final Handshake";
            status = 'HARVESTED';
            narrative = "Harvest complete. The batch is ready for the store with a full 10-year legacy score.";
        }

        return { date, event, status, narrative };
    });
}
