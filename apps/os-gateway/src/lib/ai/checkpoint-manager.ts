/**
 * CheckpointManager Utility
 * 
 * Handles periodic saving of the Silicon Village Simulation state to Supabase.
 * Ensures the "12-month time-lapse" can resume from the last saved "Heartbeat".
 */

import { getSupabase } from '@/lib/supabase';

export interface SimulationState {
    month: number;
    farmerStates: any[];
    customerStates: any[];
    marketIndex: number;
    timestamp: string;
}

export class CheckpointManager {
    private readonly TABLE_NAME = 'simulation_checkpoints';

    /**
     * Saves the current simulation snapshot.
     * At Google, we call this a "Serialized Heartbeat".
     */
    async saveCheckpoint(state: SimulationState): Promise<boolean> {
        try {
            console.warn(`[CHECKPOINT] Saving state for Month ${state.month}...`);

            const supabase = getSupabase() as any;
            const { error } = await supabase
                .from(this.TABLE_NAME)
                .upsert({
                    id: 'current_active_sim', // Singleton for the pilot phase
                    month: state.month,
                    state_json: state,
                    updated_at: new Date().toISOString()
                });

            if (error) throw error;
            return true;
        } catch (err) {
            console.error("[CHECKPOINT] Failed to save simulation state:", err);
            // Fallback: Save to LocalStorage if DB is unreachable
            if (typeof window !== 'undefined') {
                localStorage.setItem('jayeone_sim_checkpoint', JSON.stringify(state));
            }
            return false;
        }
    }

    /**
     * Retrieves the latest valid snapshot.
     */
    async loadLatestCheckpoint(): Promise<SimulationState | null> {
        try {
            const supabase = getSupabase() as any;
            const { data, error } = await supabase
                .from(this.TABLE_NAME)
                .select('state_json')
                .eq('id', 'current_active_sim')
                .single();

            if (error || !data) {
                // Try local storage recovery
                const local = localStorage.getItem('jayeone_sim_checkpoint');
                return local ? JSON.parse(local) : null;
            }

            return data.state_json as SimulationState;
        } catch (err) {
            console.error("[CHECKPOINT] Failed to load checkpoint:", err);
            return null;
        }
    }

    /**
     * Triggers a 'Clear' of the session.
     */
    async resetSimulation(): Promise<void> {
        const supabase = getSupabase() as any;
        await supabase.from(this.TABLE_NAME).delete().eq('id', 'current_active_sim');
        localStorage.removeItem('jayeone_sim_checkpoint');
    }
}

export const checkpointManager = new CheckpointManager();
