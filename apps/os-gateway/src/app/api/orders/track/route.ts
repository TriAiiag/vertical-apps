import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import { requireCustomerSession, getSupabaseServerClient } from "@/lib/security/route-guards";

/**
 * GET /api/orders/track          → Authenticated (logged-in app users)
 * GET /api/orders/track?phone=X  → Phone-based (COD / unauthenticated)
 * Rate limited: 3 requests/min per IP.
 */
export async function GET(req: NextRequest) {
  const ip = getClientIP(req);
  const isLimited = await checkRateLimit(ip, "order_track", 3, 60 * 1000);
  if (isLimited) return apiError("Too many requests. Try again in a minute.", 429);

  const { searchParams } = new URL(req.url);
  const queryPhone = searchParams.get("phone");

  if (!queryPhone) {
    // ── Path A: Authenticated (JWT session users)
    const authResult = await requireCustomerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    const supabaseAuth = await getSupabaseServerClient();
    const { data: { user } } = await supabaseAuth.auth.getUser();
    const rawPhone = user?.phone?.replace(/\D/g, "") ?? "";
    if (!rawPhone || rawPhone.length < 10) {
      return apiError("Please verify your phone number.", 400);
    }
    return fetchOrdersByPhone(rawPhone.slice(-10));
  }

  // ── Path B: Phone-only (COD customers)
  const cleanPhone = queryPhone.replace(/\D/g, "").slice(-10);
  if (cleanPhone.length !== 10) {
    return apiError("Invalid phone number. Please use 10 digits.", 400);
  }
  return fetchOrdersByPhone(cleanPhone);
}

async function fetchOrdersByPhone(phone10: string) {
  const supabase = getSupabaseServerAdmin();
  const { data: orders, error } = await supabase
    .from("orders")
    .select("id, status, payment_method, payment_status, total_amount, created_at")
    .or(
      `customer_phone.eq.${phone10},customer_phone.eq.+91${phone10},customer_phone.eq.91${phone10}`
    )
    .order("created_at", { ascending: false })
    .limit(5);

  if (error) {
    console.error("[Track API]", error);
    return apiError("Unable to fetch orders. Please try again.", 500);
  }

  const safeOrders = (orders || []).map((o: any) => ({
    id: o.id,
    shortId: String(o.id).slice(-6).toUpperCase(),
    status: o.status,
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    totalAmount: o.total_amount,
    createdAt: o.created_at,
  }));

  return apiSuccess({ orders: safeOrders, count: safeOrders.length });
}
