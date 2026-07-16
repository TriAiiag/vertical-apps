import { queryOracleForHealing, buildSuccessionPlan } from "../ai/global-oracle";
import { thermalGuard } from "../ai/thermal-guard";
import { checkpointManager, SimulationState } from "../ai/checkpoint-manager";

export interface FarmerAgent {
    id: string;
    soilBattery: number; // 0 to 100
    currentCrop: string;
    pestPressure: number; // 0 to 100
    status: 'Optimal' | 'Threatened' | 'Recovering';
    legacySecured: boolean;
}

export interface CustomerAgent {
    id: string;
    satisfaction: number; // 0 to 100
    demand: number; // willingness to buy
}

export interface SimState {
    day: number;
    farmers: FarmerAgent[];
    averageCustomerSatisfaction: number;
    logs: SimLog[];
    isBlackSwanActive: boolean;
    systemResilience: number; // Global metric
}

export interface SimLog {
    id: string;
    timestamp: Date;
    agent: 'Agent-Guardian' | 'Agent-Expert' | 'Agent-Engine' | 'System';
    message: string;
    type: 'success' | 'warning' | 'info' | 'critical';
}

const CROP_CYCLE = ["Spinach", "Carrots", "Beans", "Ginger"];

export class SiliconVillageEnvironment {
    private state: SimState;
    private customers: CustomerAgent[];

    constructor(initialState?: SimState) {
        if (initialState) {
            this.state = initialState;
            // Map plain object back to Date if needed
            this.state.logs = this.state.logs.map(l => ({ ...l, timestamp: new Date(l.timestamp) }));
            this.customers = Array.from({ length: 1000 }).map((_, i) => ({
                id: `CUST-${i + 1}`,
                satisfaction: initialState.averageCustomerSatisfaction,
                demand: Math.floor(Math.random() * 20) + 50
            }));
        } else {
            // Initialize 10 Farmers
            const farmers: FarmerAgent[] = Array.from({ length: 10 }).map((_, i) => ({
                id: `FARM-${i + 1}`,
                soilBattery: Math.floor(Math.random() * 20) + 60, // 60-80 start
                currentCrop: CROP_CYCLE[Math.floor(Math.random() * CROP_CYCLE.length)],
                pestPressure: Math.floor(Math.random() * 10),
                status: 'Optimal',
                legacySecured: false
            }));

            // Initialize 1,000 Customers
            this.customers = Array.from({ length: 1000 }).map((_, i) => ({
                id: `CUST-${i + 1}`,
                satisfaction: Math.floor(Math.random() * 10) + 85, // 85-95 start
                demand: Math.floor(Math.random() * 20) + 50
            }));

            this.state = {
                day: 1,
                farmers,
                averageCustomerSatisfaction: 90,
                logs: [{
                    id: Math.random().toString(),
                    timestamp: new Date(),
                    agent: 'System',
                    message: 'Silicon Village Simulation Initialized. 1,000 Customers, 10 Farms loaded.',
                    type: 'info'
                }],
                isBlackSwanActive: false,
                systemResilience: 100
            };
        }
    }

    public async tick(): Promise<SimState> {
        // 1. Thermal Safety Check
        await thermalGuard.checkIn();

        const currentLogs: SimLog[] = [];
        const isBlackSwanDay = this.state.day === 180; // Inject Black Swan at Month 6

        if (isBlackSwanDay) {
            this.state.isBlackSwanActive = true;
            currentLogs.push({
                id: Math.random().toString(),
                timestamp: new Date(),
                agent: 'System',
                message: 'BLACK SWAN EVENT: Severe 7-Day Regional Drought and Locust Swarm Detected.',
                type: 'critical'
            });

            // Devastate the environment
            this.state.farmers.forEach(f => {
                f.soilBattery -= 30;
                f.pestPressure += 60;
                f.status = 'Threatened';
            });
            this.state.systemResilience -= 40;
        }

        // Process Farmers
        for (const farm of this.state.farmers) {
            // Natural decay and recovery
            if (!this.state.isBlackSwanActive) {
                farm.pestPressure += Math.random() * 3; // Natural pest increase
                farm.soilBattery -= 0.5; // Natural nutrient drain
            }

            // AI Intervention Logic
            if (farm.pestPressure > 40 && farm.status !== 'Threatened') {
                farm.status = 'Threatened';
                const strategy = await queryOracleForHealing("aphids");
                currentLogs.push({
                    id: Math.random().toString(),
                    timestamp: new Date(),
                    agent: 'Agent-Expert',
                    message: `[${farm.id}] Pest Pressure > 40%. Deploying Tactical Strike: ${strategy.immediateTacticalStrike}`,
                    type: 'warning'
                });
            }

            // 72h Loop resolution (simplified: if under threat, heal over 3 days)
            if (farm.status === 'Threatened') {
                // Apply healing
                farm.pestPressure -= 15; // Fast tactical strike working
                farm.soilBattery += 2;   // Ecosystem shield charging battery

                if (farm.pestPressure < 15) {
                    farm.status = 'Recovering';
                    farm.legacySecured = true;
                    // Switch crop via Succession Logic (S2)
                    const s2Plan = buildSuccessionPlan(farm.currentCrop);
                    farm.currentCrop = s2Plan.nextSuccessorCrop;

                    currentLogs.push({
                        id: Math.random().toString(),
                        timestamp: new Date(),
                        agent: 'Agent-Guardian',
                        message: `[${farm.id}] Opportunity Secured. S2 Logic applied: Rotating to ${s2Plan.nextSuccessorCrop}. Battery charged.`,
                        type: 'success'
                    });
                }
            } else if (farm.status === 'Recovering') {
                farm.soilBattery += 1;
                if (farm.soilBattery > 80) {
                    farm.status = 'Optimal';
                }
            }

            // Bounds
            farm.soilBattery = Math.max(0, Math.min(100, farm.soilBattery));
            farm.pestPressure = Math.max(0, Math.min(100, farm.pestPressure));
        }

        // Resolve Black Swan
        if (this.state.day === 187 && this.state.isBlackSwanActive) {
            this.state.isBlackSwanActive = false;
            currentLogs.push({
                id: Math.random().toString(),
                timestamp: new Date(),
                agent: 'System',
                message: 'Black Swan Event Passed. Regional stability returning.',
                type: 'info'
            });
        }

        // Process Customers
        let totalSat = 0;
        const healthyFarms = this.state.farmers.filter(f => f.soilBattery > 50).length;

        this.customers.forEach(cust => {
            // Customer satisfaction linked to farm health (product quality)
            const qualityModifier = (healthyFarms / 10) * 5; // Up to +5 or down if low
            cust.satisfaction = Math.max(0, Math.min(100, cust.satisfaction + qualityModifier - 2.5)); // Slight natural decay
            totalSat += cust.satisfaction;
        });

        this.state.averageCustomerSatisfaction = totalSat / 1000;

        // Recover System Resilience over time if farms are healthy
        this.state.systemResilience = Math.min(100, this.state.systemResilience + (healthyFarms * 0.1));

        if (this.state.day % 30 === 0) {
            const month = this.state.day / 30;
            currentLogs.push({
                id: Math.random().toString(),
                timestamp: new Date(),
                agent: 'Agent-Engine',
                message: `Month ${month} Complete. Avg Soil Battery: ${Math.round(this.state.farmers.reduce((acc, f) => acc + f.soilBattery, 0) / 10)}%. Customer Satisfaction: ${Math.round(this.state.averageCustomerSatisfaction)}%.`,
                type: 'info'
            });

            // 2. Checkpoint Save (Monthly Auto-Save for ASUS TUF)
            await checkpointManager.saveCheckpoint({
                month: month,
                farmerStates: this.state.farmers,
                customerStates: this.customers,
                marketIndex: 0,
                timestamp: new Date().toISOString()
            } as any);
        }

        this.state.day++;
        this.state.logs = currentLogs; // Emit only new logs

        // Clone state to prevent reference mutation issues in React
        return JSON.parse(JSON.stringify(this.state));
    }

    public getState(): SimState {
        return JSON.parse(JSON.stringify(this.state));
    }
}
