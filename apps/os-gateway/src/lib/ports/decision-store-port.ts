import { ArbiterDecisionLog } from '../services/audit-service';

export interface DecisionStorePort {
    saveDecision(data: ArbiterDecisionLog): Promise<any>;
    autoListProduct(farmerId: string, cropName: string, confidence: number, status: string, image: string, decisionId: string, note?: string): Promise<void>;
    syncToPublicMap(data: ArbiterDecisionLog): Promise<void>;
}
