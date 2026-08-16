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
      .select('id, name, name_te, farm_name, location, preferred_language, crop_planting_dates')
      .eq('id', session.userId)
      .single();

    if (error) throw error;

    // ✅ FIX: Scope ALL counts to THIS farmer's data — not platform-wide
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    // Weekly orders: only orders containing THIS farmer's products
    const { data: recentOrders } = await supabase
      .from('orders')
      .select('id, customer_id, order_items!inner(products!inner(farmer_id))')
      .eq('order_items.products.farmer_id', farmer.id)
      .neq('status', 'CANCELLED')
      .gte('created_at', thirtyDaysAgo.toISOString());

    const farmerOrderCount = recentOrders?.length ?? 0;
    const activeCust = new Set(recentOrders?.map((o: any) => o.customer_id).filter(Boolean) || []).size;

    // Total revenue scoped to this farmer's products
    const { data: farmerProducts } = await supabase
      .from('products')
      .select('id, name')
      .eq('farmer_id', farmer.id);

    const farmerProductIds = farmerProducts?.map((p: any) => p.id) || [];

    let totalRevenuePaise = 0;
    if (farmerProductIds.length > 0) {
      const { data: farmerItems } = await supabase
        .from('order_items')
        .select('quantity, price_locked')
        .in('product_id', farmerProductIds);
      totalRevenuePaise = farmerItems?.reduce((sum: number, i: any) => sum + (i.price_locked * i.quantity), 0) ?? 0;
    }

    const context = {
      id: farmer.id,
      name: farmer.name,
      nameTelugu: farmer.name_te || farmer.name,
      farm: farmer.farm_name || "Jayeone Natural Farm",
      location: farmer.location || "Narpala, Anantapur",
      weeklyOrders: farmerOrderCount,
      totalRevenue: Math.round(totalRevenuePaise / 100),   // Convert paise → rupees
      activeCustomers: activeCust,
      sleepingCustomers: 0,
      todaysCrops: farmerProducts?.map((p: any) => p.name)?.slice(0, 5) || ["Tomato", "Chilli", "Banana"],
      pendingActions: farmerOrderCount > 0 ? [`${farmerOrderCount} orders in last 30 days`] : ["No orders yet — add products to get started"],
      language: farmer.preferred_language || "Telugu",
      cropPlantingDates: farmer.crop_planting_dates || []
    };

    return apiSuccess({ farmer: context });

  } catch (error: any) {
    console.error('[Farmer Context API] Internal error:', error);
    return apiError('Internal server error', 500);
  }
});
