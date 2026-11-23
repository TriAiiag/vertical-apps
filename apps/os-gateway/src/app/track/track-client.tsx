"use client";

import { useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { Phone, Loader2, Package, Truck, CheckCircle2, Clock, ArrowRight, RotateCcw, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { FARMER_WHATSAPP } from "../../lib/feature-flags";

// ─── STATUS DEFINITIONS ──────────────────────────────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; icon: any; color: string; bg: string; step: number }> = {
  PENDING_HARVEST: { label: "Preparing Harvest", icon: Clock,        color: "text-amber-400",   bg: "bg-amber-500/10 border-amber-500/20",   step: 1 },
  HARVESTED:       { label: "Harvested",         icon: Package,       color: "text-blue-400",    bg: "bg-blue-500/10 border-blue-500/20",     step: 2 },
  OUT_FOR_DELIVERY:{ label: "Out for Delivery",  icon: Truck,         color: "text-violet-400",  bg: "bg-violet-500/10 border-violet-500/20", step: 3 },
  COMPLETED:       { label: "Delivered",         icon: CheckCircle2,  color: "text-emerald-400", bg: "bg-emerald-500/10 border-emerald-500/20",step: 4 },
  CANCELLED:       { label: "Cancelled",         icon: RotateCcw,     color: "text-red-400",     bg: "bg-red-500/10 border-red-500/20",        step: 0 },
};

const TIMELINE_STEPS = [
  { key: "PENDING_HARVEST", label: "Order Received" },
  { key: "HARVESTED",       label: "Harvested" },
  { key: "OUT_FOR_DELIVERY",label: "On the Way" },
  { key: "COMPLETED",       label: "Delivered" },
];

interface TrackedOrder {
  id: string;
  shortId: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  totalAmount: number;
  createdAt: string;
}

export default function TrackOrderPage() {
  const [phone, setPhone] = useState("");
  const [orders, setOrders] = useState<TrackedOrder[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [authReady, setAuthReady] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const trackingRequest = useRef<AbortController | null>(null);
  const currentBuyer = useRef<string | null>(null);

  useEffect(() => {
    const { data: { subscription } } = getSupabase().auth.onAuthStateChange((_event, session) => {
      const buyer = session?.user.id ?? null;
      if (currentBuyer.current !== buyer) {
        trackingRequest.current?.abort();
        setOrders(null);
        setError("");
        setLoading(false);
        currentBuyer.current = buyer;
      }
      setAccessToken(session?.access_token ?? null);
      setAuthReady(true);
    });
    return () => {
      subscription.unsubscribe();
      trackingRequest.current?.abort();
    };
  }, []);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authReady || loading) return;
    setError("");
    setOrders(null);

    const digits = phone.replace(/\D/g, "");
    if (!accessToken && digits.length < 10) {
      setError("సరైన 10 అంకెల నంబర్ నమోదు చేయండి. / Enter a valid 10-digit phone number.");
      return;
    }

    const request = new AbortController();
    trackingRequest.current = request;
    setLoading(true);
    try {
      const endpoint = accessToken ? '/api/orders/track' : `/api/orders/track/public?phone=${digits}`;
      const res = await fetch(endpoint, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        credentials: accessToken ? 'omit' : 'same-origin',
        signal: request.signal,
      });
      const data = await res.json();
      if (request.signal.aborted) return;
      if (!res.ok) {
        setError("ఆర్డర్‌లను తెరవలేకపోయాం. మళ్లీ ప్రయత్నించండి. / Could not load orders. Please try again.");
        return;
      }
      if (data.accountLinked === false) {
        setError("ఈ ఖాతాకు ఆర్డర్‌లు లింక్ కాలేదు. సరైన ఖాతాతో సైన్ ఇన్ చేయండి లేదా సహాయం పొందండి. / Sign in to the linked account or contact support.");
      }
      setOrders(data.orders ?? []);
    } catch {
      if (!request.signal.aborted) setError("కనెక్షన్ సమస్య. మళ్లీ ప్రయత్నించండి. / Connection error. Please try again.");
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 font-sans text-white">
      {/* Ambient glow */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-emerald-500/5 blur-[120px] pointer-events-none rounded-full" />

      {/* Header */}
      <div className="sticky top-0 z-40 bg-neutral-950/80 backdrop-blur-xl border-b border-white/10 px-6 py-4 flex justify-between items-center">
        <Link href="/store" className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors text-sm font-semibold">
          ← Store
        </Link>
        <h1 className="text-sm font-black uppercase tracking-[0.2em]">Track Your Order</h1>
        <div className="w-16" />
      </div>

      <main className="max-w-lg mx-auto px-6 py-12 space-y-8">

        {/* Hero */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-4 py-1.5 text-emerald-400 text-xs font-black uppercase tracking-widest mb-4">
            <Truck size={14} /> Live Order Status
          </div>
          <h2 className="text-3xl font-black tracking-tight">Where's my order?</h2>
          <p className="text-neutral-400 text-sm">{accessToken ? 'Track orders from your account.' : 'Enter the phone number you ordered with.'}</p>
        </div>

        {/* Phone Form */}
        <form onSubmit={handleTrack} className="space-y-4">
          {!accessToken && <div className="flex gap-3">
            <div className="flex items-center bg-white/5 border border-white/10 rounded-2xl px-4 py-3.5 text-neutral-400 font-bold text-lg shrink-0">
              +91
            </div>
            <input
              type="tel"
              placeholder="9876543210"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              className="flex-1 bg-white/[0.05] border border-white/10 text-white rounded-2xl py-3.5 px-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all text-lg tracking-wider placeholder:text-neutral-600"
              autoFocus
            />
          </div>}

          {error && (
            <p className="text-red-400 text-sm text-center bg-red-500/10 border border-red-500/20 rounded-xl py-2 px-4">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!authReady || loading || (!accessToken && phone.length < 10)}
            className="w-full py-4 rounded-full bg-emerald-500 text-black font-black text-base hover:bg-emerald-400 active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-[0_0_30px_-5px_rgba(16,185,129,0.3)]"
          >
            {loading ? (
              <><Loader2 size={18} className="animate-spin" /> Looking up...</>
            ) : (
              <><Phone size={18} /> Track Orders <ArrowRight size={16} /></>
            )}
          </button>
        </form>

        {/* Results */}
        {orders !== null && (
          <div className="space-y-4">
            {orders.length === 0 ? (
              <div className="text-center py-12 bg-white/[0.03] border border-white/10 rounded-3xl">
                <ShoppingBag size={32} className="text-neutral-700 mx-auto mb-3" />
                <p className="text-neutral-400 font-semibold">{accessToken ? 'ఆర్డర్‌లు లేవు / No orders found.' : 'No orders found for this number.'}</p>
                {!accessToken && <p className="text-neutral-600 text-sm mt-1">Double-check the phone used at checkout.</p>}
                <Link href="/store" className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 bg-emerald-500 text-black rounded-full font-black text-sm hover:bg-emerald-400 transition-all">
                  <ShoppingBag size={14} /> Shop Now
                </Link>
              </div>
            ) : (
              <>
                <p className="text-xs text-neutral-500 uppercase tracking-widest font-black text-center">
                  {orders.length} order{orders.length > 1 ? "s" : ""} found
                </p>
                {orders.map((order) => {
                  const cfg = STATUS_CONFIG[order.status] ?? STATUS_CONFIG.PENDING_HARVEST;
                  const Icon = cfg.icon;
                  const orderDate = new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

                  return (
                    <div key={order.id} className="bg-white/[0.03] border border-white/[0.08] rounded-3xl overflow-hidden">
                      {/* Order Header */}
                      <div className="p-5 flex justify-between items-start border-b border-white/[0.06]">
                        <div>
                          <p className="text-[10px] text-neutral-600 uppercase tracking-widest font-black">Order</p>
                          <p className="text-white font-black text-lg font-mono tracking-wider">#{order.shortId}</p>
                          <p className="text-neutral-500 text-[11px] mt-0.5">{orderDate}</p>
                        </div>
                        <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-black ${cfg.bg} ${cfg.color}`}>
                          <Icon size={12} />
                          {cfg.label}
                        </div>
                      </div>

                      {/* Progress Timeline */}
                      {order.status !== "CANCELLED" && (
                        <div className="px-5 py-4 border-b border-white/[0.06]">
                          <div className="flex items-center justify-between gap-1">
                            {TIMELINE_STEPS.map((step, i) => {
                              const currentStep = cfg.step;
                              const isDone = step.key === "COMPLETED" ? currentStep >= 4 : STATUS_CONFIG[step.key]?.step <= currentStep;
                              const isActive = STATUS_CONFIG[step.key]?.step === currentStep;

                              return (
                                <div key={step.key} className="flex flex-col items-center flex-1">
                                  <div className={`w-full h-1 rounded-full mb-1.5 transition-colors ${isDone ? "bg-emerald-500" : "bg-white/10"}`} />
                                  <span className={`text-[8px] font-black uppercase tracking-wide text-center ${isActive ? "text-emerald-400" : isDone ? "text-neutral-300" : "text-neutral-600"}`}>
                                    {step.label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Footer */}
                      <div className="px-5 py-4 flex justify-between items-center">
                        <div>
                          <p className="text-[10px] text-neutral-600 uppercase tracking-widest font-black">Total</p>
                          <p className="text-emerald-400 font-black text-lg">₹{(order.totalAmount / 100).toFixed(0)}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase border ${
                            order.paymentStatus === "COD_PAID" ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" :
                            order.paymentStatus === "PAID"     ? "bg-blue-500/10 border-blue-500/20 text-blue-400" :
                            "bg-white/5 border-white/10 text-neutral-400"
                          }`}>
                            {order.paymentMethod === "COD" ? "Pay on Delivery" : "Online Paid"}
                          </span>
                          <Link
                            href={`/store/receipt/${order.id}`}
                            className="px-3 py-1.5 bg-white/5 border border-white/10 rounded-xl text-[10px] font-black text-neutral-300 hover:bg-white/10 transition-colors uppercase tracking-wider"
                          >
                            Receipt →
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}

        {/* Footer nudge — Truth Pass: no fake number; honest state until the
            owner sets NEXT_PUBLIC_FARMER_WHATSAPP. */}
        <div className="text-center pt-4">
          <p className="text-neutral-600 text-xs">
            {FARMER_WHATSAPP
              ? <>Questions? WhatsApp us at{" "}
                  <a
                    href={`https://wa.me/${FARMER_WHATSAPP}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-500 underline font-semibold"
                  >
                    +91 {FARMER_WHATSAPP.slice(2)}
                  </a></>
              : "Questions? WhatsApp support is coming soon."}
          </p>
        </div>
      </main>
    </div>
  );
}
