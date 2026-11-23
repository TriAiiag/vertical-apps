import { getSupabaseServerAdmin } from "@/lib/supabase";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import { withFarmerAuth } from "@/lib/security/with-auth";

const LINE_PAGE_SIZE = 200;
const HUNDRED = BigInt(100);
const HALF_PAISE = BigInt(50);

interface SellerOrderHeader {
  id: string;
  status: string;
  created_at: string;
  customer_name: string | null;
}

function maskedBuyer(name: string | null) {
  const first = Array.from(name?.trim() ?? "")[0];
  return first ? first.toLocaleUpperCase() + "***" : "Customer";
}

function sellerOrdersResponse(orders: unknown[]) {
  const response = apiSuccess({ orders });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const GET = withFarmerAuth(async (session, req) => {
  try {
    if (await checkRateLimit(getClientIP(req), "farmer_orders", 20, 60_000)) {
      return apiError("కొద్దిసేపటి తర్వాత మళ్లీ ప్రయత్నించండి. / Rate limit exceeded.", 429);
    }

    const supabase = getSupabaseServerAdmin();
    const { data: farmer, error: farmerError } = await supabase.from("farmers")
      .select("id")
      .eq("user_id", session.userId)
      .maybeSingle();
    if (farmerError) throw farmerError;
    if (!farmer) return apiError("రైతు ఖాతా లింక్ కాలేదు. / Farmer profile not linked.", 404);

    // Restrict the header page to orders with a seller line. The embedded row
    // only establishes membership. Complete seller lines are paged below.
    const { data: orders, error: headerError } = await supabase.from("orders")
      .select("id, status, created_at, customer_name, order_items!inner(id, products!inner(farmer_id))")
      .eq("order_items.products.farmer_id", farmer.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1, { referencedTable: "order_items" })
      .limit(20);
    if (headerError) throw headerError;
    const headers: SellerOrderHeader[] = orders;
    if (headers.length === 0) return sellerOrdersResponse([]);

    const orderIds = headers.map(order => order.id);
    const byOrder = new Map<string, {
      items: { name: string; quantity: number; priceLocked: number }[];
      hundredthsOfPaise: bigint;
    }>();
    let cursor: string | undefined;

    // Keyset pagination keeps one order's lines across page boundaries.
    // An empty page ends the scan even if PostgREST caps rows below our limit.
    while (true) {
      const query = supabase.from("order_items")
        .select("id, order_id, product_name, quantity, price_locked, products!inner(farmer_id)")
        .in("order_id", orderIds)
        .eq("products.farmer_id", farmer.id)
        .order("id")
        .limit(LINE_PAGE_SIZE);
      const { data: lines, error: lineError } = await (cursor ? query.gt("id", cursor) : query);
      if (lineError) throw lineError;
      if (lines.length === 0) break;

      const nextCursor: string = lines[lines.length - 1].id;
      if (cursor && nextCursor <= cursor) throw new Error("Seller line cursor did not advance");
      cursor = nextCursor;
      for (const line of lines) {
        const quantity = Number(line.quantity);
        const scaledQuantity = Math.round(quantity * 100); // quantity is NUMERIC(10,2)
        if (!Number.isSafeInteger(scaledQuantity) || scaledQuantity <= 0 ||
            !Number.isSafeInteger(line.price_locked) || line.price_locked < 0) {
          throw new Error("Invalid seller line amount");
        }
        const group = byOrder.get(line.order_id) ?? { items: [], hundredthsOfPaise: BigInt(0) };
        group.items.push({ name: line.product_name, quantity, priceLocked: line.price_locked });
        group.hundredthsOfPaise += BigInt(scaledQuantity) * BigInt(line.price_locked);
        byOrder.set(line.order_id, group);
      }
    }

    return sellerOrdersResponse(headers.flatMap(order => {
      const group = byOrder.get(order.id);
      if (!group) return [];
      const sellerSubtotalPaise = Number((group.hundredthsOfPaise + HALF_PAISE) / HUNDRED);
      if (!Number.isSafeInteger(sellerSubtotalPaise)) throw new Error("Seller subtotal exceeds safe integer range");
      return [{
        id: order.id,
        status: order.status,
        createdAt: order.created_at,
        customerDisplay: maskedBuyer(order.customer_name),
        items: group.items,
        sellerSubtotalPaise,
      }];
    }));
  } catch {
    console.error("[Farmer orders] Failed to load seller fulfillment");
    return apiError("ఆర్డర్‌లను తెరవలేకపోయాం. / Could not load orders.");
  }
});
