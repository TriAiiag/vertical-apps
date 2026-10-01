import { getSupabaseServerAdmin } from "@/lib/supabase";
import { FarmerAppShell } from "@/components/shared/smart-farmer-systems";
import { redirect } from "next/navigation";
import { NotificationInbox } from "@/components/farmer/notification-inbox";
import { getSupabaseServerClient } from "@/lib/security/route-guards";
import { AddProductForm } from "./add-product-form";

export const dynamic = 'force-dynamic';

export default async function FarmerPage() {
  // 1. Resolve the authenticated user from the Supabase session
  const sessionClient = await getSupabaseServerClient();
  const { data: { user } } = await sessionClient.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const supabase = getSupabaseServerAdmin();

  // 2. Look up THIS farmer's record by their authenticated user ID
  const { data: farmer, error } = await supabase
    .from('farmers')
    .select('*')
    .eq('user_id', user.id)
    .single();

  if (error || !farmer) {
    console.warn("[FarmerPage] No farmer record found for this user. Redirecting to onboard.");
    redirect("/onboard");
  }

  // 2. Load REAL counts for the shell/dashboard
  
  // Weekly orders count (current week)
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - (today.getDay() || 7) + 1);
  const weekStartStr = monday.toISOString().split('T')[0];

  const { count: weeklyOrdersCount } = await supabase
    .from('weekly_orders')
    .select('*', { count: 'exact', head: true })
    .eq('week_start', weekStartStr);

  // Active customers count
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const { data: recentOrders } = await supabase
    .from('orders')
    .select('customer_id, order_items!inner(products!inner(farmer_id))')
    .eq('order_items.products.farmer_id', farmer.id)
    .neq('status', 'CANCELLED')
    .gte('created_at', thirtyDaysAgo.toISOString());

  const activeCustomersCount = new Set(recentOrders?.map((o: { customer_id: string | null }) => o.customer_id) || []).size;

  // 3. Fetch Full Recent Orders for this farmer (masking customer names)
  const { data: farmerOrdersRaw } = await supabase
    .from('orders')
    .select(`
      id, customer_name, total_amount, status, created_at,
      order_items!inner(
        product_name, quantity, price_locked,
        products!inner(farmer_id)
      )
    `)
    .eq('order_items.products.farmer_id', farmer.id)
    .order('created_at', { ascending: false })
    .limit(10);

  // Today's harvest (ready crops) — scoped to THIS farmer
  const { data: products } = await supabase
    .from('products')
    .select('name')
    .eq('farmer_id', farmer.id)
    .eq('is_active', true);
  
  const todaysCrops = products?.map((p: any) => p.name) || [];
  
  // 4. Load Trust & Sync Metadata
  const { data: latestTrust } = await supabase
    .from('arbiter_decisions')
    .select('final_status, confidence, created_at')
    .eq('farmer_id', farmer.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const { count: pendingSyncCount } = await supabase
    .from('products')
    .select('*', { count: 'exact', head: true })
    .eq('farmer_id', farmer.id)
    .eq('is_active', false);

  // 5. Load unread farmer notifications (price alerts, system messages)
  const { data: notifications } = await supabase
    .from('farmer_notifications')
    .select('id, type, title, message, created_at')
    .eq('farmer_id', farmer.id)
    .eq('is_read', false)
    .order('created_at', { ascending: false })
    .limit(5);

  // 6. Load active listings for the farmer
  const { data: activeListings } = await supabase
    .from('products')
    .select('id, name, price_per_unit, stock_available, available_quantity, is_price_surged, surge_reason')
    .eq('farmer_id', farmer.id)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(5);

  return (
    <FarmerAppShell>
      {/* This content is shown when mode === "dashboard" */}
      <div className="p-6 pb-32">
        <header className="mb-8">
          <h1 className="text-3xl font-black text-white">
            Namaskaram, {farmer.name}
          </h1>
          <p className="text-neutral-500 text-sm mt-1">
            {farmer.farm_name || farmer.name} Farm • {farmer.language || "Telugu"}
          </p>
        </header>

        <div className="grid grid-cols-2 gap-4">
          <div className="p-4 bg-white/[0.03] border border-white/[0.06] rounded-2xl">
            <p className="text-neutral-500 text-xs font-bold uppercase tracking-widest">Weekly Orders</p>
            <p className="text-2xl font-black text-emerald-500 mt-1">{weeklyOrdersCount || 0}</p>
          </div>
          <div className="p-4 bg-white/[0.03] border border-white/[0.06] rounded-2xl">
            <p className="text-neutral-500 text-xs font-bold uppercase tracking-widest">Active Customers</p>
            <p className="text-2xl font-black text-blue-500 mt-1">{activeCustomersCount || 0}</p>
          </div>
          
          <div className="col-span-2 p-5 bg-emerald-500/5 border border-emerald-500/10 rounded-3xl mt-2">
            <div className="flex justify-between items-start mb-4">
              <div>
                <p className="text-emerald-500/70 text-[10px] font-black uppercase tracking-widest">Trust Verification</p>
                <h3 className="text-white font-bold text-lg mt-0.5">Market Readiness</h3>
              </div>
              {latestTrust && (
                <div className="px-3 py-1 bg-emerald-500 text-black text-[10px] font-black rounded-full uppercase">
                  {latestTrust.final_status} • {latestTrust.confidence}%
                </div>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <div className="flex justify-between text-[10px] mb-1">
                  <span className="text-neutral-500 uppercase font-bold">Unpublished Scans</span>
                  <span className="text-white font-black">{pendingSyncCount || 0} ITEMS</span>
                </div>
                <div className="w-full h-1.5 bg-white/5 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${Math.min((pendingSyncCount || 0) * 10, 100)}%` }} />
                </div>
              </div>
            </div>
            <p className="text-[9px] text-neutral-500 italic mt-3 font-medium">
              {pendingSyncCount && pendingSyncCount > 0 
                ? "Items awaiting your price confirmation in the Native App." 
                : "All verified scans are live on the marketplace."}
            </p>
          </div>
        </div>

        <section className="mt-8">
          <h2 className="text-neutral-500 text-xs font-bold uppercase tracking-widest mb-4">📦 Recent Orders</h2>
          <div className="flex flex-col gap-3">
            {farmerOrdersRaw && farmerOrdersRaw.length > 0 ? (
              // Deduplicate orders by ID for the display
              Array.from(new Map(farmerOrdersRaw.map((o: any) => [o.id, o])).values()).slice(0, 10).map((order: any) => (
                <div key={order.id} className="p-4 bg-white/[0.02] border border-white/5 rounded-2xl flex flex-col gap-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-white font-bold">{order.customer_name ? order.customer_name[0].toUpperCase() + "***" : "Customer"}</p>
                      <p className="text-neutral-500 text-xs">{new Date(order.created_at).toLocaleDateString()}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-emerald-400 font-black">₹{order.total_amount ? order.total_amount / 100 : 0}</p>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                        order.status === 'COMPLETED' ? 'bg-emerald-500/20 text-emerald-400' :
                        order.status === 'CANCELLED' ? 'bg-red-500/20 text-red-400' :
                        'bg-amber-500/20 text-amber-400'
                      }`}>
                        {order.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 pt-2 border-t border-white/5">
                    {order.order_items
                      .filter((i: any) => i.products?.farmer_id === farmer.id)
                      .map((item: any) => (
                      <p key={item.id || item.product_name} className="text-xs text-neutral-400">
                        {item.quantity}x {item.product_name}
                      </p>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-neutral-700 text-xs italic">No orders received yet.</p>
            )}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-neutral-500 text-xs font-bold uppercase tracking-widest mb-4">Today&apos;s Harvest Ready</h2>
          <div className="flex flex-wrap gap-2">
            {todaysCrops.length > 0 ? (
              todaysCrops.map((crop: string) => (
                <span key={crop} className="px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-xs text-emerald-400 font-bold">
                  {crop}
                </span>
              ))
            ) : (
              <p className="text-neutral-700 text-xs italic">No crops marked active yet.</p>
            )}
          </div>
        </section>

        <section className="mt-8">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-neutral-500 text-xs font-bold uppercase tracking-widest">
              📦 Your Live Listings
            </h2>
          </div>
          
          <AddProductForm />

          {activeListings && activeListings.length > 0 && (
            <div className="flex flex-col gap-3 mt-4">
              {activeListings.map((p: any) => (
                <div key={p.id} className="p-4 bg-emerald-500/5 border border-emerald-500/20 rounded-2xl flex justify-between items-center">
                  <div>
                    <p className="text-white font-bold">{p.name}</p>
                    <p className="text-neutral-500 text-xs">{p.available_quantity} kg available</p>
                    {p.is_price_surged && (
                      <p className="text-amber-400 text-[10px] mt-1 uppercase font-bold">
                        ⚡ Price Adjusted — {p.surge_reason}
                      </p>
                    )}
                  </div>
                  <p className="text-emerald-400 text-xl font-black">₹{(p.price_per_unit / 100).toFixed(2)}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <NotificationInbox initialNotifications={notifications ?? []} />

        <div className="mt-12 p-8 border-2 border-dashed border-white/5 rounded-3xl flex flex-col items-center justify-center text-center">
            <p className="text-neutral-600 text-sm">Dashboard analytics and order deep-dive coming soon</p>
        </div>
      </div>
    </FarmerAppShell>
  );
}
