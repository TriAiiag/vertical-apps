import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";

export async function POST(req: NextRequest) {
    const authResult = await requireAdminSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    const supabase = getSupabaseServerAdmin();

    try {
        console.warn("🔄 Resetting Living Digital Twin Simulation...");

        // 1. Reset simulation_state to default values
        const { error: simErr } = await supabase
            .from("simulation_state")
            .update({
                day_of_year: 1,
                is_black_swan: false,
                resilience: 100.00,
                customer_satisfaction: 90.00
            })
            .eq("id", 1);

        if (simErr) throw simErr;

        // 2. Restore all 30 plots to optimal state
        const { error: plotsErr } = await supabase
            .from("sovereign_plots")
            .update({
                health_index: 100.00,
                soil_moisture: 50.00,
                pest_level: 0.00,
                temperature: 25.00,
                humidity: 60.00,
                status: "Optimal",
                last_scouted_at: null
            });

        if (plotsErr) throw plotsErr;

        // 3. Clear old advisory logs to keep output clean
        const { error: logsErr } = await supabase
            .from("advisory_logs")
            .delete()
            .neq("id", "00000000-0000-0000-0000-000000000000"); // Deletes all rows safely

        if (logsErr) throw logsErr;

        return NextResponse.json({
            success: true,
            message: "Sovereign multi-region digital twin simulation successfully reset to Day 1."
        });

    } catch (err: any) {
        console.error("[SimulationReset API] Error:", err);
        return NextResponse.json({
            success: false,
            error: err.message || "Failed to reset simulation"
        }, { status: 500 });
    }
}
