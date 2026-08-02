import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";

/**
 * GET /api/orders/track/public
 * Returns a minimal, safe timeline for guest COD customers.
 * Rate limited strictly by IP and phone to prevent scraping.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const rawPhone = url.searchParams.get("phone")?.replace(/\D/g, "") ?? "";
  
  if (!rawPhone || rawPhone.length < 10) {
    return apiError("Please verify your phone number.", 400);
  }
  
  const ip = getClientIP(req);
  const phone10 = rawPhone.slice(-10);

  // Rate limit by IP+phone: 5 requests / min
  const rateLimitKey = `track_public_${ip}_${phone10}`;
  const isLimited = await checkRateLimit(ip, rateLimitKey, 5, 60 * 1000);
  if (isLimited) return apiError("Too many requests. Try again in a minute.", 429);

  const supabase = getSupabaseServerAdmin();

  // Query only minimal fields required for timeline
  const { data: orders, error } = await supabase
    .from("orders")
    .select("id, status, created_at")
    .or(`customer_phone.eq.${phone10},customer_phone.eq.+91${phone10},customer_phone.eq.91${phone10}`)
    .order("created_at", { ascending: false })
    .limit(10);

  if (error) {
    console.error("[Track Public API]", error);
    return apiError("Unable to fetch orders. Please try again.", 500);
  }

  // Return safe DTO (only status timeline, NO PII, NO prices)
  const safeOrders = (orders || []).map((o: {
    id: string;
    status: string;
    created_at: string;
  }) => ({
    id: o.id,
    status: o.status,
    created_at: o.created_at,
  }));

  return apiSuccess({ orders: safeOrders });
}
