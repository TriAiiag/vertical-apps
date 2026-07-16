import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';

export async function GET(req: NextRequest) {
  try {
    const unauthorized = await requireAdminSession(req);
    if (unauthorized) return unauthorized;

    const { searchParams } = new URL(req.url);
    const weekStart = searchParams.get("week_start") || new Date().toISOString().split("T")[0];

    const supabase = getSupabaseServerAdmin();

    // Fetch all confirmed orders for the given week
    // Joined with customers to get delivery details
    const { data: orders, error } = await supabase
      .from('weekly_orders')
      .select(`
        id,
        items,
        total_amount,
        delivery_city,
        customers (
          name,
          phone,
          area,
          address
        )
      `)
      .eq('week_start', weekStart)
      .neq('status', 'cancelled');

    if (error) throw error;

    // Transform data for the PackingSlip UI
    const packingList = orders.map((order: any) => {
      const items = order.items.map((item: any) => ({
        name: item.product_name,
        qty: item.qty_kg,
        unit: 'kg'
      }));

      const totalWeight = items.reduce((acc: number, item: any) => acc + item.qty, 0);

      return {
        orderId: order.id,
        customerName: order.customers.name,
        phone: order.customers.phone,
        area: order.customers.area,
        address: order.customers.address,
        items,
        totalWeight,
        city: order.delivery_city,
        // Vitality goal is a placeholder for now, usually derived from customer metrics
        vitalityGoal: "Immunity Boost" 
      };
    });

    return apiSuccess({ packingList });

  } catch (error: any) {
    console.error('[Packing List API]', error);
    return apiError(error.message);
  }
}
