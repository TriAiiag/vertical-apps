import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";

export async function GET(req: NextRequest) {
    const authResult = await requireAdminSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    const supabase = getSupabaseServerAdmin();

    try {
        // Fetch simulation state
        let { data: simState } = await supabase
            .from("simulation_state")
            .select("*")
            .eq("id", 1)
            .single();

        if (!simState) {
            const { data: newState, error: initErr } = await supabase
                .from("simulation_state")
                .insert([{ id: 1, day_of_year: 1, is_black_swan: false, resilience: 100.00, customer_satisfaction: 90.00 }])
                .select()
                .single();
            if (initErr) throw initErr;
            simState = newState;
        }

        // Fetch all plots and their farmers
        const { data: plots, error: plotsErr } = await supabase
            .from("sovereign_plots")
            .select("*, farmer_profiles:farmer_id(*)")
            .order("created_at", { ascending: true });

        if (plotsErr) throw plotsErr;

        // Fetch recent advisory logs
        const { data: logs, error: logsErr } = await supabase
            .from("advisory_logs")
            .select("*, farmer_profiles:farmer_id(*)")
            .order("created_at", { ascending: false })
            .limit(15);

        if (logsErr) throw logsErr;

        return NextResponse.json({
            success: true,
            state: {
                day: simState.day_of_year,
                isBlackSwanActive: simState.is_black_swan,
                systemResilience: simState.resilience,
                averageCustomerSatisfaction: simState.customer_satisfaction,
                farmers: plots.map((p: any) => ({
                    id: p.id,
                    farmerId: p.farmer_profiles?.id,
                    name: p.name,
                    farmerName: p.farmer_profiles?.name,
                    phone: p.farmer_profiles?.phone,
                    language: p.farmer_profiles?.language,
                    region: p.farmer_profiles?.region,
                    crop: p.crop_name,
                    health: Number(p.health_index),
                    moisture: Number(p.soil_moisture),
                    pest: Number(p.pest_level),
                    temp: Number(p.temperature),
                    humidity: Number(p.humidity),
                    status: p.status,
                    lastScouted: p.last_scouted_at
                })),
                logs: logs.map((l: any) => ({
                    id: l.id,
                    timestamp: l.created_at,
                    farmerName: l.farmer_profiles?.name,
                    region: l.farmer_profiles?.region,
                    crop: l.crop_name,
                    disease: l.disease_name,
                    affectedArea: l.affected_area_pct,
                    immediateAdvice: l.recovery_timeline?.immediate,
                    longtermAdvice: l.recovery_timeline?.longterm,
                    agentId: l.recovery_timeline?.agentId
                }))
            }
        });

    } catch (err: any) {
        console.error("[SimulationState API] Error:", err);
        return NextResponse.json({
            success: false,
            error: err.message || "Failed to fetch simulation state"
        }, { status: 500 });
    }
}
