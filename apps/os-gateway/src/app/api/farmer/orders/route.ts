import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import { withFarmerAuth } from "@/lib/security/with-auth";

/** Mask customer name to first initial + stars for farmer privacy */
function maskName(name?: string): string {
  if (!name) return "Customer";
  return name.trim()[0].toUpperCase() + "***";
}

/**
 * GET /api/farmer/orders
 * Returns the last 20 orders that contain THIS farmer's products.
 * Privacy-safe: customer name is masked, address and phone NEVER returned.
 * Auth: Farmer session required (withFarmerAuth HOF).
 */
export const GET = withFarmerAuth(async (session, req) => {
  try {
    const ip = getClientIP(req as NextRequest);
    const isLimited = await checkRateLimit(ip, "farmer_orders", 20, 60 * 1000);
    if (isLimited) return apiError("Rate limit exceeded.", 429);

    const supabase = getSupabaseServerAdmin();

    // 1. Resolve the farmer record from the Supabase user ID
    const { data: farmer, error: farmerErr } = await supabase
      .from("farmers")
      .select("id")
      .eq("user_id", session.userId)
      .single();

    if (farmerErr || !farmer) return apiError("Farmer profile not found.", 404);

    // 2. Get IDs of this farmer's products
    const { data: farmerProducts } = await supabase
      .from("products")
      .select("id, name")
      .eq("farmer_id", farmer.id);

    if (!farmerProducts || farmerProducts.length === 0) {
      return apiSuccess({ orders: [], message: "No products listed yet." });
    }

    const productIds = farmerProducts.map((p: any) => p.id);

    // 3. Fetch order_items that reference this farmer's products
    const { data: orderItems, error: itemsErr } = await supabase
      .from("order_items")
      .select("order_id, product_id, product_name, quantity, price_locked")
      .in("product_id", productIds)
      .order("created_at", { ascending: false })
      .limit(200); // Fetch a generous batch, then dedupe by order

    if (itemsErr) throw itemsErr;

    if (!orderItems || orderItems.length === 0) {
      return apiSuccess({ orders: [], message: "No orders yet." });
    }

    // 4. Get the unique order IDs
    const orderIds = [...new Set(orderItems.map((i: any) => i.order_id))].slice(0, 20);

    // 5. Fetch those orders — NO address, NO full phone
    const { data: orders, error: ordersErr } = await supabase
      .from("orders")
      .select("id, customer_name, status, payment_method, payment_status, total_amount, created_at")
      .in("id", orderIds)
      .order("created_at", { ascending: false });

    if (ordersErr) throw ordersErr;

    // 6. Build per-order item list (only THIS farmer's items)
    const itemsByOrder = orderItems.reduce((acc: Record<string, any[]>, item: any) => {
      if (!acc[item.order_id]) acc[item.order_id] = [];
      acc[item.order_id].push({
        name: item.product_name,
        quantity: item.quantity,
        priceLocked: item.price_locked,
      });
      return acc;
    }, {});

    // 7. Shape response — mask customer name, NEVER expose PII
    const safeOrders = (orders || []).map((o: any) => ({
      id: o.id,
      customerDisplay: maskName(o.customer_name),  // "R***" only
      status: o.status,
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
      totalAmount: o.total_amount,  // Paise — divide by 100 for ₹
      createdAt: o.created_at,
      items: itemsByOrder[o.id] || [],
    }));

    return apiSuccess({ orders: safeOrders, total: safeOrders.length });
  } catch (err: any) {
    console.error("[GET /api/farmer/orders]", err);
    return apiError(err.message || "Failed to load orders.");
  }
});
