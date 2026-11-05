import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { apiSuccess, apiError } from '@/lib/api-utils';
import { getClientIP } from "@/lib/security/ip-utils";
import { withFarmerAuth } from "@/lib/security/with-auth";

// r181 (Issue #145 part B / PR #146 adjudication): fix the identity mapping and the
// live-schema column list; keep the response contract the frontend already reads.
//
// Identity: session.userId is an auth.users.id, NOT a farmers.id. The farmer row is
// resolved through farmers.user_id (partial UNIQUE index), then the returned entity
// id is used for child queries. Same pattern as /api/products and /api/farmer/orders.
//
// Columns: only live-verified columns are selected (information_schema probe r180):
// name, name_telugu, language, crop_planting_dates. farm_name / location / name_te /
// preferred_language do not exist in the live migration chain.
//
// Metrics (r180 adjudication §2): weeklyOrders is now a TRUE 7-day count (was a
// 30-day count mislabeled weekly); totalRevenue counts only REALIZED money
// (payment_status PAID/COD_PAID, status != CANCELLED) per the live orders CHECK
// domain; sleepingCustomers = customers seen in 90d but not in 30d (was hard-coded 0);
// todaysCrops only lists active products. Query errors now fail loud (500) instead
// of collapsing to silent zeros.
export const GET = withFarmerAuth(async (session, req) => {
  try {
    const ip = getClientIP(req as any);
    const isLimited = await checkRateLimit(ip, 'farmer_context', 15, 60 * 1000);
    if (isLimited) {
      return apiError('Rate limit exceeded.', 429);
    }

    const supabase = getSupabaseServerAdmin();

    const { data: farmer, error: farmerError } = await supabase
      .from('farmers')
      .select('id, name, name_telugu, language, crop_planting_dates')
      .eq('user_id', session.userId)
      .single();

    if (farmerError) {
      // Error taxonomy (r181 shadow-B NB-2): only "no such row" is a 404;
      // schema/transient errors are 500s and must not masquerade as "not found".
      if (farmerError.code === 'PGRST116') {
        return apiError('Farmer profile not found.', 404);
      }
      console.error('[Farmer Context API] Farmer lookup error:', farmerError);
      return apiError('Internal server error', 500);
    }
    if (!farmer) {
      return apiError('Farmer profile not found.', 404);
    }

    // ── Metric windows ──────────────────────────────────────────────────────
    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const ninetyDaysAgo = new Date(now);
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

    // Weekly orders: orders in the last 7 days containing THIS farmer's products.
    const { data: weekOrders, error: weekOrdersError } = await supabase
      .from('orders')
      .select('id, customer_id, order_items!inner(products!inner(farmer_id))')
      .eq('order_items.products.farmer_id', farmer.id)
      .neq('status', 'CANCELLED')
      .gte('created_at', sevenDaysAgo.toISOString());

    if (weekOrdersError) {
      console.error('[Farmer Context API] Weekly orders query failed:', weekOrdersError);
      return apiError('Internal server error', 500);
    }

    // 90-day order set (for active + sleeping customer counts).
    const { data: quarterOrders, error: quarterOrdersError } = await supabase
      .from('orders')
      .select('id, customer_id, created_at, order_items!inner(products!inner(farmer_id))')
      .eq('order_items.products.farmer_id', farmer.id)
      .neq('status', 'CANCELLED')
      .gte('created_at', ninetyDaysAgo.toISOString());

    if (quarterOrdersError) {
      console.error('[Farmer Context API] Quarterly orders query failed:', quarterOrdersError);
      return apiError('Internal server error', 500);
    }

    const weeklyOrders = weekOrders?.length ?? 0;
    const activeCustomers = new Set(
      (quarterOrders ?? [])
        .filter((o: any) => o.created_at && o.created_at >= thirtyDaysAgo.toISOString())
        .map((o: any) => o.customer_id)
        .filter(Boolean)
    ).size;
    const quarterCustomers = new Set(
      (quarterOrders ?? []).map((o: any) => o.customer_id).filter(Boolean)
    ).size;
    // Product definition (r180): a sleeping customer ordered from this farmer in the
    // last 90 days but not in the last 30. Replaced the previous hard-coded 0.
    const sleepingCustomers = Math.max(0, quarterCustomers - activeCustomers);

    // ── Crops on sale today: active products only, newest first ────────────
    const { data: farmerProducts, error: productsError } = await supabase
      .from('products')
      .select('id, name')
      .eq('farmer_id', farmer.id)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(50);

    if (productsError) {
      console.error('[Farmer Context API] Products query failed:', productsError);
      return apiError('Internal server error', 500);
    }

    const todaysCrops = (farmerProducts ?? []).map((p: any) => p.name).slice(0, 5);

    // ── Realized revenue: all-time, PAID/COD_PAID only, excludes cancelled ──
    // Attribution is via order_items.product_id over ALL of the farmer's products
    // (including delisted ones — order_items.product_id is ON DELETE RESTRICT on
    // live, so history survives delisting). payment filter follows the live orders
    // CHECK domain: COD_PENDING|COD_PAID|PENDING|PAID|FAILED|REFUNDED|REFUND_INITIATED.
    let totalRevenuePaise = 0;
    // Revenue attribution must include INACTIVE (delisted) products too — history
    // keeps counting — so ids come from a separate unfiltered products query.
    const { data: allFarmerProducts, error: allProductsError } = await supabase
      .from('products')
      .select('id')
      .eq('farmer_id', farmer.id);

    if (allProductsError) {
      console.error('[Farmer Context API] All-products query failed:', allProductsError);
      return apiError('Internal server error', 500);
    }

    const allProductIds = (allFarmerProducts ?? []).map((p: any) => p.id);
    if (allProductIds.length > 0) {
      const { data: farmerItems, error: itemsError } = await supabase
        .from('order_items')
        .select('quantity, price_locked, orders!inner(payment_status, status)')
        .in('product_id', allProductIds)
        .in('orders.payment_status', ['PAID', 'COD_PAID'])
        .neq('orders.status', 'CANCELLED');

      if (itemsError) {
        console.error('[Farmer Context API] Revenue query failed:', itemsError);
        return apiError('Internal server error', 500);
      }
      totalRevenuePaise = (farmerItems ?? []).reduce(
        (sum: number, i: any) => sum + (i.price_locked * Number(i.quantity)), 0
      );
    }

    const context = {
      id: farmer.id,
      name: farmer.name,
      nameTelugu: farmer.name_telugu || farmer.name,
      // TODO(product): farm/location have no backing column in the live schema
      // (r180 Blocker B). These are explicit product placeholders until a
      // farm-profile migration lands — not a data leak, but not real data either.
      farm: "Jayeone Natural Farm",
      location: "Narpala, Anantapur",
      weeklyOrders,
      totalRevenue: Math.round(totalRevenuePaise / 100),   // paise → rupees
      activeCustomers,
      sleepingCustomers,
      todaysCrops: todaysCrops.length > 0 ? todaysCrops : ["No active listings — add products to get started"],
      pendingActions: weeklyOrders > 0 ? [`${weeklyOrders} orders in last 7 days`] : ["No orders yet — add products to get started"],
      language: farmer.language || "Telugu",
      cropPlantingDates: farmer.crop_planting_dates || []
    };

    return apiSuccess({ farmer: context });

  } catch (error: any) {
    console.error('[Farmer Context API] Internal error:', error);
    return apiError('Internal server error', 500);
  }
});
