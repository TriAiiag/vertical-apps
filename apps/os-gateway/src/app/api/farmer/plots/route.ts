import { withFarmerAuth } from "@/lib/security/with-auth";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";

export const GET = withFarmerAuth(async (session, req) => {
    try {
        const supabase = getSupabaseServerAdmin();

        const { data: plots, error } = await supabase
            .from("sovereign_plots")
            .select("*")
            .eq("farmer_id", session.userId)
            .order("created_at", { ascending: false });

        if (error) {
            console.error("[FarmerPlots GET] DB Error:", error);
            return NextResponse.json({ error: "Failed to fetch plots." }, { status: 500 });
        }

        return NextResponse.json({ success: true, plots });
    } catch (err: unknown) {
        console.error("[plots GET] Error:", err);
        return NextResponse.json({ success: false, error: "Internal error" }, { status: 500 });
    }
});

