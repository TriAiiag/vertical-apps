import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";

/**
 * GET /api/orders/track?phone=9876543210
 * Returns last 5 orders for this phone number.
 * NO AUTH required — phone IS the identity.
 * Rate limited: 3 requests/min per IP to prevent scraping.
 * NEVER returns address or customer_id. Status timeline only.
 */
export async function GET(req: NextRequest) {
  const ip = getClientIP(req);
  const isLimited = await checkRateLimit(ip, "order_track", 3, 60 * 1000);
  if (isLimited) return apiError("Too many requests. Try again in a minute.", 429);

  const { searchParams } = new URL(req.url);
  const rawPhone = searchParams.get("phone")?.replace(/\D/g, "") ?? "";

  if (!rawPhone || rawPhone.length < 10) {
    return apiError("Please provide a valid phone number.", 400);
  }

  // Normalize: strip leading 0/91, keep last 10 digits
  const phone10 = rawPhone.slice(-10);

  const supabase = getSupabaseServerAdmin();

  const { data: orders, error } = await supabase
    .from("orders")
    .select("id, status, payment_method, payment_status, total_amount, created_at")
    .or(`customer_phone.eq.${phone10},customer_phone.eq.+91${phone10},customer_phone.eq.91${phone10}`)
    .order("created_at", { ascending: false })
    .limit(5);

  if (error) {
    console.error("[Track API]", error);
    return apiError("Unable to fetch orders. Please try again.", 500);
  }

  // Return safe subset — NO address, NO name beyond first char
  const safeOrders = (orders || []).map((o: {
    id: string;
    status: string;
    payment_method: string;
    payment_status: string;
    total_amount: number;
    created_at: string;
  }) => ({
    id: o.id,
    shortId: String(o.id).slice(-6).toUpperCase(),  // "ABC123" for display
    status: o.status,
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    totalAmount: o.total_amount,
    createdAt: o.created_at,
  }));

  return apiSuccess({ orders: safeOrders, count: safeOrders.length });
}
