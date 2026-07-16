import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireCronSecret } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';

async function runSimulation(req: NextRequest) {
    const startTime = Date.now();
    try {
        const unauthorized = await requireCronSecret(req);
        if (unauthorized) return unauthorized;

        const supabase = getSupabaseServerAdmin();

        console.warn("🚀 Starting Nightly 2AM Simulation Suite...");

        // 1. Setup "Ghost Farmers" for simulation
        const ghostFarmerCount = 5;
        let { data: ghostFarmers, error: farmerError } = await supabase
            .from('farmers')
            .select('id, name')
            .limit(ghostFarmerCount);

        // Fallback to customers if farmers table is missing
        if (farmerError || !ghostFarmers || ghostFarmers.length === 0) {
            console.warn("⚠️ Farmers table missing or empty, falling back to customers...");
            const { data: customers, error: custError } = await supabase
                .from('customers')
                .select('id, name')
                .limit(ghostFarmerCount);
            
            if (custError) throw custError;
            ghostFarmers = customers;
        }

        if (!ghostFarmers || ghostFarmers.length === 0) {
            return apiError("No farmers or customers available to simulate detections.");
        }

        // 2. Detection Stress: Batch-insert 1000+ detections
        const batchSize = 100; // Supabase batch size
        const totalSimulations = 1000;
        const Batches = totalSimulations / batchSize;
        
        let totalInserted = 0;
        const diseaseOptions = ["Early Blight", "Late Blight", "Leaf Curl", "Powdery Mildew", "Root Rot"];
        const crops = ["Tomato", "Papaya", "Banana", "Chilli"];

        for (let i = 0; i < Batches; i++) {
            const batchDetections = Array.from({ length: batchSize }).map(() => {
                const farmer = ghostFarmers[Math.floor(Math.random() * ghostFarmers.length)];
                return {
                    farmer_id: farmer.id,
                    crop: crops[Math.floor(Math.random() * crops.length)],
                    disease: diseaseOptions[Math.floor(Math.random() * diseaseOptions.length)],
                    confidence: Math.round(70 + Math.random() * 25),
                    remedy: JSON.stringify({ immediate: "Wait for sun", preparation: "Traditional", application: "Morning" }),
                    model_used: "simulation-engine-v1",
                    followup_status: 'pending',
                    source_text: "SIMULATION: Engine Stress Test",
                    // Removed is_simulation as it's missing from schema
                    created_at: new Date().toISOString()
                };
            });

            const { error: insertError } = await supabase
                .from('disease_detections')
                .insert(batchDetections);
            
            if (insertError) throw insertError;
            totalInserted += batchSize;
        }

        // 3. Logic Cascade: Trigger farm-update for a subset
        const subsetToUpdate = 20;
        console.warn(`📡 Triggering Logic Cascade for ${subsetToUpdate} detections...`);
        
        const { data: recentSims } = await supabase
            .from('disease_detections')
            .select('*')
            .eq('source_text', 'SIMULATION: Engine Stress Test')
            .order('created_at', { ascending: false })
            .limit(subsetToUpdate);

        if (recentSims) {
            const updatePromises = recentSims.map((sim: {
                farmer_id: string;
                crop: string;
            }) => {
                return fetch(`${req.nextUrl.origin}/api/ai/farm-update`, {
                    method: 'POST',
                    headers: { 
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${process.env.CRON_SECRET}`
                    },
                    body: JSON.stringify({
                        farmer_id: sim.farmer_id,
                        crop_name: sim.crop,
                        lat: 14.6 + (Math.random() - 0.5) * 0.1,
                        lng: 77.8 + (Math.random() - 0.5) * 0.1,
                        current_affected_pct: Math.random() * 100
                    })
                }).catch(e => console.error("Sim Cascade Failed:", e.message));
            });
            await Promise.all(updatePromises);
        }

        const duration = (Date.now() - startTime) / 1000;

        return apiSuccess({
            summary: {
                total_detections_simulated: totalInserted,
                logic_cascades_triggered: subsetToUpdate,
                execution_time_seconds: duration,
                timestamp: new Date().toISOString()
            }
        });

    } catch (err: any) {
        console.error("Simulation error:", err);
        return apiError(err.message || "Simulation failed");
    }
}

export async function GET(req: NextRequest) {
    return runSimulation(req);
}

export async function POST(req: NextRequest) {
    return runSimulation(req);
}
