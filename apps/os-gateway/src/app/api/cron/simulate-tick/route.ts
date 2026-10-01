import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { queryOracleForHealing } from "@/lib/ai/global-oracle";
import { requireAdminSession } from "@/lib/security/route-guards";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";

// Helper to map crop to standard pest signals
const PEST_SIGNALS: Record<string, string> = {
    "Groundnut": "Aphid Clusters",
    "Chilli": "Leaf Curl Thrips",
    "Sugarcane": "Red Rot Spores",
    "Onion": "Purple Blotch Mold",
    "Wheat": "Leaf Rust Pustules",
    "Cotton": "Bollworm Infestation"
};

// C3 FIX (revised): This route is NOT a cron — it's called by the admin simulation page.
// Use requireAdminSession (cookie-based) instead of requireCronSecret (header-based).
// Add rate limiting to prevent credit burn even from authenticated users.
async function checkSimulationAuth(req: NextRequest) {
    const authResult = await requireAdminSession(req);
    if (authResult) return authResult;

    // Rate limit: 30 requests per 10 seconds per admin (prevents rapid credit burn)
    const ip = getClientIP(req);
    const isLimited = await checkRateLimit(ip, 'simulate-tick', 30, 10 * 1000);
    if (isLimited) {
        return NextResponse.json({ error: "Rate limit exceeded. Slow down." }, { status: 429 });
    }
    return null;
}

export async function POST(req: NextRequest) {
    const authResult = await checkSimulationAuth(req);
    if (authResult) return authResult;

    return runSimulationTick(req);
}

export async function GET(req: NextRequest) {
    const authResult = await checkSimulationAuth(req);
    if (authResult) return authResult;

    return runSimulationTick(req);
}

async function runSimulationTick(req: NextRequest) {
    const startTime = Date.now();
    const supabase = getSupabaseServerAdmin();

    try {
        // 1. Resolve target Day of Year and Active State
        let targetDay: number | null = null;
        let forceBlackSwan = false;

        // Try reading body if present
        try {
            const body = await req.json();
            if (body && typeof body.day === "number") targetDay = body.day;
            if (body && body.blackSwan) forceBlackSwan = true;
        } catch {
            // No body, read search params instead
            const url = new URL(req.url);
            const dParam = url.searchParams.get("day");
            if (dParam) targetDay = parseInt(dParam, 10);
            if (url.searchParams.get("blackSwan") === "true") forceBlackSwan = true;
        }

        // Fetch persisted simulation state
        let { data: simState } = await supabase
            .from("simulation_state")
            .select("*")
            .eq("id", 1)
            .single();

        if (!simState) {
            // Initialize if missing
            const { data: newState, error: initErr } = await supabase
                .from("simulation_state")
                .insert([{ id: 1, day_of_year: 1, is_black_swan: false, resilience: 100.00, customer_satisfaction: 90.00 }])
                .select()
                .single();
            if (initErr) throw initErr;
            simState = newState;
        }

        const currentDay = targetDay ?? simState.day_of_year;
        const nextDay = (currentDay % 365) + 1;
        const isBlackSwan = forceBlackSwan || simState.is_black_swan || currentDay === 180;

        // 2. Fetch distinct weather data for this day across all three regions
        const { data: weatherLogs, error: weatherErr } = await supabase
            .from("historical_weather")
            .select("*")
            .eq("day_of_year", currentDay);

        if (weatherErr || !weatherLogs || weatherLogs.length === 0) {
            throw new Error(`Weather profiles not found for day ${currentDay}. Ensure 016 migration ran successfully.`);
        }

        const weatherMap: Record<string, any> = {};
        weatherLogs.forEach((w: any) => {
            weatherMap[w.region] = w;
        });

        // 3. Fetch seeded plots and their corresponding farmer profiles
        const { data: plots, error: plotsErr } = await supabase
            .from("sovereign_plots")
            .select("*, farmer_profiles:farmer_id(*)");

        if (plotsErr || !plots || plots.length === 0) {
            throw new Error("No sovereign plots found. Seed profiles using the 016 migration.");
        }

        const simulatedPlots: any[] = [];
        const logsCreated: string[] = [];
        let optimalCount = 0;

        // 4. Tick environmental calculations for each of the 30 plots
        for (const plot of plots) {
            const farmer = plot.farmer_profiles;
            const region = farmer.region;
            const weather = weatherMap[region] || { temp: 25.00, humidity: 60.00, rain: 0.00, pest_multiplier: 1.00 };

            let moisture = Number(plot.soil_moisture);
            let pest = Number(plot.pest_level);
            let health = Number(plot.health_index);
            let status = plot.status;
            let lastScouted = plot.last_scouted_at;

            // Environmental stress calculations (Droughts, Rainfall, Temperature)
            if (weather.rain > 0) {
                moisture += Number(weather.rain) * 2.2;
            } else {
                // Natural dry-out based on temperature
                moisture -= 0.5 + (Number(weather.temp) - 25) * 0.08;
            }
            if (isBlackSwan && currentDay >= 180 && currentDay <= 187) {
                // Drought & Locust stress
                moisture -= 6.0;
                pest += 12.0;
            } else {
                // Natural pest pressure decay or increase
                pest += Number(weather.pest_multiplier) * (Math.random() * 1.8 + 0.4);
            }

            // Boundary checks
            moisture = Math.max(10, Math.min(100, moisture));
            pest = Math.max(0, Math.min(100, pest));

            // Health calculation based on stresses
            let healthDecay = 0;
            if (pest > 30) healthDecay += (pest - 30) * 0.9;
            if (moisture < 35) healthDecay += (35 - moisture) * 0.7;
            if (moisture > 85) healthDecay += (moisture - 85) * 0.4;

            health = Math.max(0, Math.min(100, health - healthDecay));

            // Status transitions & AI agent synthesis triggers
            if (health < 75 && status === "Optimal") {
                status = "Threatened";
            }

            if (status === "Threatened") {
                // Run dynamic RAG + Gemini synthesis in native language!
                const pestSignal = PEST_SIGNALS[plot.crop_name] || "General Pathogen Stress";
                
                try {
                    const advice = await queryOracleForHealing(pestSignal, {
                        crop_name: plot.crop_name,
                        language: farmer.language,
                        lat: Number(plot.lat),
                        lng: Number(plot.lng)
                    });

                    // Log synthesis success
                    logsCreated.push(`[${farmer.region} | ${farmer.name}] Synthesized AI advice for ${plot.crop_name}: Fast: ${advice.immediateTacticalStrike.substring(0, 50)}...`);

                    // Save log to database
                    await supabase.from("advisory_logs").insert([{
                        farmer_id: farmer.id,
                        crop_name: plot.crop_name,
                        disease_name: pestSignal,
                        affected_area_pct: Math.round(pest / 2),
                        health_trend: "DETERIORATING",
                        recovery_timeline: {
                            immediate: advice.immediateTacticalStrike,
                            longterm: advice.ecosystemShield,
                            agentId: advice.id
                        },
                        recheck_at: new Date(Date.now() + 72 * 3600 * 1000).toISOString()
                    }]);

                    // Apply curative impact
                    pest = Math.max(0, pest - 22.00);
                    health = Math.min(100, health + 12.00);

                    if (pest < 15 && health >= 85) {
                        status = "Recovering";
                    }
                } catch (err: any) {
                    console.error("AI pathology diagnostic failed during simulation:", err.message);
                }
            } else if (status === "Recovering") {
                health = Math.min(100, health + 4.00);
                pest = Math.max(0, pest - 3.00);
                if (health >= 90 && pest < 10) {
                    status = "Optimal";
                }
            } else {
                // Natural slow healing when optimal
                health = Math.min(100, health + 1.00);
            }

            if (status === "Optimal") {
                optimalCount++;
            }

            // Downstream auto-listing logic for top-grade crops
            if (health >= 85 && pest < 10 && farmer.auto_list_products) {
                // Phase 0a: integer-paise contract — base prices are paise
                // (75 → 7500p = ₹75/kg etc.). The old rupee-magnitude seeds
                // fed the split-brain from the simulation side.
                const basePrices: Record<string, number> = {
                    "Groundnut": 7500,
                    "Chilli": 14000,
                    "Sugarcane": 4000,
                    "Onion": 3000,
                    "Wheat": 3200,
                    "Cotton": 6500
                };
                const price = basePrices[plot.crop_name] || 9000;

                await supabase.from("products").upsert({
                    farmer_id: farmer.id,
                    name: `${plot.crop_name} (${plot.name})`,
                    price_per_unit: price,
                    original_price: price,
                    unit: "kg",
                    stock_available: 400 + Math.floor(Math.random() * 500),
                    available_quantity: 400 + Math.floor(Math.random() * 500),
                    category: "Produce",
                    description: `Premium organic ${plot.crop_name} harvested directly from ${plot.name} in ${farmer.region}. Certified 100% no synthetic pesticides sprayed by JayeoneOS AI Notary.`,
                    is_active: true,
                    arbiter_status: "VERIFIED",
                    market_grade: "A",
                    source: "simulation",
                    created_at: new Date().toISOString(),
                    last_scan_at: new Date().toISOString()
                }, {
                    onConflict: "farmer_id,name"
                });
            }

            // Update sovereign plot state in DB
            const { error: updateErr } = await supabase
                .from("sovereign_plots")
                .update({
                    soil_moisture: moisture,
                    pest_level: pest,
                    health_index: health,
                    temperature: weather.temp,
                    humidity: weather.humidity,
                    status,
                    last_scouted_at: new Date().toISOString()
                })
                .eq("id", plot.id);

            if (updateErr) throw updateErr;

            simulatedPlots.push({
                id: plot.id,
                name: plot.name,
                region,
                crop: plot.crop_name,
                health: Math.round(health),
                moisture: Math.round(moisture),
                pest: Math.round(pest),
                status
            });
        }

        // 5. Update and persist simulation-wide stats
        const finalResilience = Math.min(100, Math.round(60 + (optimalCount / 30) * 40));
        const finalSat = Math.min(100, Math.round(75 + (optimalCount / 30) * 20));
        const nextBlackSwan = isBlackSwan && currentDay < 187; // End swan on day 187

        await supabase
            .from("simulation_state")
            .update({
                day_of_year: nextDay,
                is_black_swan: nextBlackSwan,
                resilience: finalResilience,
                customer_satisfaction: finalSat
            })
            .eq("id", 1);

        const duration = (Date.now() - startTime) / 1000;

        return NextResponse.json({
            success: true,
            summary: {
                day_simulated: currentDay,
                next_scheduled_day: nextDay,
                black_swan_active: isBlackSwan,
                global_resilience: finalResilience,
                customer_satisfaction: finalSat,
                plots_scouted: simulatedPlots.length,
                optimal_plots: optimalCount,
                threatened_plots: simulatedPlots.filter(p => p.status === "Threatened").length,
                logs: logsCreated,
                execution_time_seconds: duration
            }
        });

    } catch (err: any) {
        console.error("[SimulateTick API] Error:", err);
        return NextResponse.json({
            success: false,
            error: err.message || "Simulation tick processing failed"
        }, { status: 500 });
    }
}
