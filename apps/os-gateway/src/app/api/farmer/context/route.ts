import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { getClientIP } from "@/lib/security/ip-utils";
import { withFarmerAuth } from "@/lib/security/with-auth";

export const GET = withFarmerAuth(async (session, req) => {
  try {
    const ip = getClientIP(req as any);
    const isLimited = await checkRateLimit(ip, 'farmer_context', 15, 60 * 1000);
    if (isLimited) {
      return apiError('Rate limit exceeded.', 429);
    }

    const supabase = getSupabaseServerAdmin();

    const { data: farmer, error } = await supabase
      .from('farmers')
      .select('*')
      .eq('id', session.userId)
      .single();

    if (error) throw error;

    // Fetch aggregate stats for the companion
    const { count: orders } = await supabase.from('orders').select('*', { count: 'exact', head: true });
    const { count: activeCust } = await supabase.from('customers').select('*', { count: 'exact', head: true }).eq('status', 'active');
    
    const context = {
      id: farmer.id,
      name: farmer.name,
      nameTelugu: farmer.name_te || farmer.name,
      farm: farmer.farm_name || "Jayeone Natural Farm",
      location: farmer.location || "Narpala, Anantapur",
      weeklyOrders: orders || 0,
      totalRevenue: 5000, // Aggregate later
      activeCustomers: activeCust || 0,
      sleepingCustomers: 12,
      todaysCrops: ["Tomato", "Chilli", "Banana"],
      pendingActions: ["Check thrips on Chilli", "2 new orders"],
      language: farmer.preferred_language || "Telugu",
      cropPlantingDates: farmer.crop_planting_dates || []
    };

    return apiSuccess({ farmer: context });

  } catch (error: any) {
    console.error('[Farmer Context API]', error);
    return apiError(error.message);
  }
});
