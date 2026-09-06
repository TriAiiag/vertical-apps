import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { apiSuccess, apiError } from '@/lib/api-utils';

export async function GET(req: NextRequest) {
  try {
    const unauthorized = await requireAdminSession(req);
    if (unauthorized) return unauthorized;

    const { searchParams } = new URL(req.url);
    const weekStart = searchParams.get('week');

    // Initialize Supabase admin client to bypass RLS for server-side fetches
    const supabaseAdmin = getSupabaseServerAdmin();

    // Fetch real orders from the `orders` table instead of the mock `weekly_orders`
    const { data: orders, error } = await supabaseAdmin
      .from('orders')
      .select(`
        *,
        order_items(quantity, price_locked, products(name))
      `)
      // Active pre-completion order statuses. The previous third entry was
      // a lowercase phantom that never matched a row; IN_VERIFICATION is
      // the real status between PENDING_HARVEST and HARVESTED.
      .in('status', ['PENDING_HARVEST', 'IN_VERIFICATION', 'HARVESTED']);

    if (error) {
      console.error("Supabase error fetching orders:", error);
      // 🛡️ INFO DISCLOSURE FIX: Generic message
      return apiError('Unable to fetch orders.');
    }

    // Grouping logic for the UI expectations
    const CITY_COLOURS: Record<string, string> = {
      "AP": "#1A7A4A",
      "Hyderabad": "#1A5276",
      "Bangalore": "#6C3483",
      "Default": "#000000",
    };

    const grouped: Record<string, any> = {};

    // WHY: strict mode can't infer the type of joined Supabase rows without
    // explicit typing. Define the shape we're reading from the select() above.
    interface OrderRow {
        id: string;
        status: string;
        total_amount: number;
        customer_name?: string;
        customer_phone?: string;
        customer_address?: string;
        customers?: { name?: string; phone?: string; area?: string; neighborhood_pod?: string } | null;
        order_items?: Array<{ quantity: number; price_locked: number; products?: { name?: string } | null }>;
    }

    orders?.forEach((order: OrderRow) => {
      // Sometimes due to schema changes customers might not be joined if customer_id is null.
      // We will fall back to the raw columns (customer_name) if customer_id didn't link.
      const custName = order.customers?.name || order.customer_name || "Unknown Customer";
      const custPhone = order.customers?.phone || order.customer_phone || "";
      const custArea = order.customers?.area || order.customer_address || "Local Delivery";

      // Simple heuristic for city based on area substring
      let city = "Hyderabad"; // Default for Jayeone
      const areaLower = custArea.toLowerCase();
      if (areaLower.includes("anantapur") || areaLower.includes("visakhapatnam") || areaLower.includes("ap")) {
          city = "AP";
      } else if (areaLower.includes("bangalore") || areaLower.includes("blr")) {
          city = "Bangalore";
      }
      
      if (!grouped[city]) {
        grouped[city] = {
          city: city,
          colour: CITY_COLOURS[city] || CITY_COLOURS["Default"],
          total_kg: 0,
          total_amount: 0,
          orders: []
        };
      }

      // Calculate kg
      let order_kg = 0;
      let parsedItems: any[] = [];
      
      if (order.order_items && Array.isArray(order.order_items)) {
          parsedItems = order.order_items.map((item: any) => {
              const kg = item.quantity || 1;
              order_kg += kg;
              return {
                  product_name: item.products?.name || "Farm Produce",
                  qty_kg: kg,
                  price: item.price_locked || 0
              };
          });
      } else {
          // Fallback if no order_items (e.g. legacy test data)
          parsedItems = [{ product_name: "Mixed Box", qty_kg: 2, price: order.total_amount }];
          order_kg = 2;
      }

      grouped[city].total_kg += order_kg;
      grouped[city].total_amount += order.total_amount || 0;

      grouped[city].orders.push({
        customer_name: custName,
        phone: custPhone,
        area: custArea,
        address: custArea, 
        items: parsedItems,
        total_kg: order_kg,
        total_amount: order.total_amount || 0,
        status: order.status
      });
    });

    return apiSuccess({
      groups: Object.values(grouped),
    });

  } catch (err: any) {
    console.error("Error formatting weekly orders:", err);
    return apiError('An unexpected error occurred.');
  }
}
