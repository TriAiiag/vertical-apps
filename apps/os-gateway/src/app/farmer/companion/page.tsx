import { getSupabaseServerAdmin } from "@/lib/supabase";
import FarmCompanion from "@/components/shared/farm-companion";
import { redirect } from "next/navigation";

export const dynamic = 'force-dynamic';

export default async function FarmerCompanionPage() {
    const supabase = getSupabaseServerAdmin();
    
    // In a real production app, we get the farmer ID from auth:
    // const { data: { user } } = await supabase.auth.getUser();
    // For this prototype, we'll fetch a mock farmer to simulate logged-in state.
    
    // 1. Fetch Farmer Preferences
    const { data: farmer, error } = await supabase
        .from('customers')
        .select('*')
        .limit(1)
        .single();
        
    if (error || !farmer) {
        console.error("Failed to load farmer context");
        redirect("/onboard");
    }

    // 2. Build the dynamic context
    const dynamicContext = {
        name: farmer.name || "Anna",
        nameTelugu: farmer.name || "అన్నా",
        farm: "Jayeone Natural Farm",
        location: `${farmer.lat}, ${farmer.lng}`,
        weeklyOrders: 12,
        totalRevenue: 2840,
        activeCustomers: 18,
        sleepingCustomers: 4,
        todaysCrops: ["Tomato", "Spinach"],
        pendingActions: ["2 new orders from Anantapur", "Update harvest log"],
        languagePreference: farmer.preferred_language || "Telugu"
    };

    return (
        <main className="w-full h-screen bg-neutral-950">
            <FarmCompanion />
        </main>
    );
}
