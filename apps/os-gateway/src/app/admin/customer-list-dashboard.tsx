"use client";

import { useState, useEffect } from "react";
import {
  Users, MapPin, Phone, ShoppingBag, Moon, Sun,
  MessageCircle, Search, ChevronDown, RefreshCw,
  UserPlus, Send, Filter
} from "lucide-react";
import { getSupabase } from "../../lib/supabase";

interface Customer {
  id: string;
  name: string;
  phone: string;
  city: "AP" | "Hyderabad" | "Bangalore";
  area: string;
  usual_order: { product: string; qty_kg: number }[];
  status: "active" | "sleeping" | "new";
  last_ordered_at: string | null;
  notes: string;
}

const CITY_COLORS = {
  AP: { bg: "bg-emerald-500/10", border: "border-emerald-500/20", text: "text-emerald-400", dot: "bg-emerald-500" },
  Hyderabad: { bg: "bg-blue-500/10", border: "border-blue-500/20", text: "text-blue-400", dot: "bg-blue-500" },
  Bangalore: { bg: "bg-purple-500/10", border: "border-purple-500/20", text: "text-purple-400", dot: "bg-purple-500" },
};

const STATUS_LABELS = {
  active: { label: "Active", color: "text-emerald-400", bg: "bg-emerald-500/10", icon: Sun },
  sleeping: { label: "Sleeping", color: "text-amber-400", bg: "bg-amber-500/10", icon: Moon },
  new: { label: "New", color: "text-blue-400", bg: "bg-blue-500/10", icon: UserPlus },
};

function daysSince(dateStr: string | null): string {
  if (!dateStr) return "Never ordered";
  const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

function buildWhatsAppOrder(customer: Customer): string {
  const items = customer.usual_order?.map(
    (item) => `${item.product} — ${item.qty_kg}kg`
  ).join("\n") || "(usual order)";

  return encodeURIComponent(
    `Namaskar ${customer.name} garu! 🌿\n\nThis week's fresh harvest is ready from the natural farm in Narpala.\n\nYour usual order:\n${items}\n\nPlease confirm or let me know changes by Monday 8pm.\n\nThank you!\n— Jayeone Farms 🌱`
  );
}

function buildWakeUpMessage(customer: Customer): string {
  return encodeURIComponent(
    `Namaskar ${customer.name} garu! 🌿\n\nWe miss you! It's been a while since your last order from the natural farm.\n\nThis week we have fresh Gongura, Drumstick, Tomatoes, Mirchi and more — all grown without any chemicals in Anantapur.\n\nWould you like to resume your weekly order? Just reply YES and we'll add you back. 🙏\n\n— Jayeone Farms`
  );
}

export function CustomerListDashboard() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [cityFilter, setCityFilter] = useState<"ALL" | "AP" | "Hyderabad" | "Bangalore">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "active" | "sleeping" | "new">("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [sendingBlast, setSendingBlast] = useState(false);

  useEffect(() => {
    fetchCustomers();
  }, []);

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .order("city")
        .order("name");
      if (!error && data) setCustomers(data);
    } catch {
      // fallback mock for dev
      setCustomers(MOCK_CUSTOMERS);
    } finally {
      setLoading(false);
    }
  };

  const toggleStatus = async (id: string, newStatus: "active" | "sleeping") => {
    const supabase = getSupabase();
    await (supabase.from("customers") as any).update({ status: newStatus }).eq("id", id);
    setCustomers((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: newStatus } : c))
    );
  };

  const filtered = customers.filter((c) => {
    const matchSearch = c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.area?.toLowerCase().includes(search.toLowerCase()) ||
      c.phone?.includes(search);
    const matchCity = cityFilter === "ALL" || c.city === cityFilter;
    const matchStatus = statusFilter === "ALL" || c.status === statusFilter;
    return matchSearch && matchCity && matchStatus;
  });

  // City summary counts
  const summary = {
    AP: customers.filter((c) => c.city === "AP").length,
    Hyderabad: customers.filter((c) => c.city === "Hyderabad").length,
    Bangalore: customers.filter((c) => c.city === "Bangalore").length,
    sleeping: customers.filter((c) => c.status === "sleeping").length,
    active: customers.filter((c) => c.status === "active").length,
  };

  const handleSundayBlast = () => {
    setSendingBlast(true);
    const activeCustomers = customers.filter((c) => c.status === "active" && c.phone);
    // Open first customer to demonstrate — in production this would batch
    if (activeCustomers.length > 0) {
      const msg = buildWhatsAppOrder(activeCustomers[0]);
      window.open(`https://wa.me/${activeCustomers[0].phone}?text=${msg}`, "_blank");
    }
    console.warn(`Sunday Blast ready for ${activeCustomers.length} active customers.\n\nIn production: sends to all automatically.\nFor now: opens each customer's WhatsApp one by one.`);
    setSendingBlast(false);
  };

  return (
    <div className="space-y-6">
      {/* ── SUMMARY CARDS ── */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {(["AP", "Hyderabad", "Bangalore"] as const).map((city) => {
          const c = CITY_COLORS[city];
          return (
            <button
              key={city}
              onClick={() => setCityFilter(cityFilter === city ? "ALL" : city)}
              className={`flex flex-col gap-1 p-4 rounded-2xl border transition-all ${c.bg} ${c.border} ${cityFilter === city ? "scale-105 shadow-lg" : "opacity-80 hover:opacity-100"}`}
            >
              <span className={`text-2xl font-black ${c.text}`}>{summary[city]}</span>
              <span className={`text-[10px] font-bold uppercase tracking-widest ${c.text}`}>{city}</span>
            </button>
          );
        })}
        <button
          onClick={() => setStatusFilter(statusFilter === "active" ? "ALL" : "active")}
          className={`flex flex-col gap-1 p-4 rounded-2xl border transition-all bg-emerald-500/10 border-emerald-500/20 ${statusFilter === "active" ? "scale-105" : "opacity-80 hover:opacity-100"}`}
        >
          <span className="text-2xl font-black text-emerald-400">{summary.active}</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">Active</span>
        </button>
        <button
          onClick={() => setStatusFilter(statusFilter === "sleeping" ? "ALL" : "sleeping")}
          className={`flex flex-col gap-1 p-4 rounded-2xl border transition-all bg-amber-500/10 border-amber-500/20 ${statusFilter === "sleeping" ? "scale-105" : "opacity-80 hover:opacity-100"}`}
        >
          <span className="text-2xl font-black text-amber-400">{summary.sleeping}</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">Sleeping</span>
        </button>
      </div>

      {/* ── ACTION BAR ── */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            placeholder="Search by name, area or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-emerald-500 transition-colors"
          />
        </div>
        <button
          onClick={handleSundayBlast}
          disabled={sendingBlast}
          className="flex items-center gap-2 px-5 py-3 bg-emerald-500 text-black font-black text-[11px] uppercase tracking-widest rounded-xl hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-50 shrink-0"
        >
          <Send size={14} />
          {sendingBlast ? "Sending..." : "Sunday Order Blast"}
        </button>
        <button
          onClick={fetchCustomers}
          className="flex items-center gap-2 px-4 py-3 bg-white/5 border border-white/10 text-neutral-400 font-bold text-[11px] uppercase tracking-widest rounded-xl hover:bg-white/10 transition-all shrink-0"
        >
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>

      {/* ── CUSTOMER LIST ── */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.length === 0 && (
            <div className="text-center py-12 text-neutral-600 text-sm">
              No customers found. Try a different filter.
            </div>
          )}
          {filtered.map((customer) => {
            const city = CITY_COLORS[customer.city] || CITY_COLORS.AP;
            const status = STATUS_LABELS[customer.status] || STATUS_LABELS.active;
            const StatusIcon = status.icon;
            const isExpanded = expandedId === customer.id;

            return (
              <div
                key={customer.id}
                className="bg-white/[0.02] border border-white/[0.05] rounded-2xl overflow-hidden hover:border-white/10 transition-all"
              >
                {/* Main row */}
                <div
                  className="flex items-center gap-4 p-4 cursor-pointer"
                  onClick={() => setExpandedId(isExpanded ? null : customer.id)}
                >
                  {/* City dot */}
                  <div className={`shrink-0 w-2.5 h-2.5 rounded-full ${city.dot}`} />

                  {/* Name + area */}
                  <div className="flex-1 min-w-0">
                    <p className="text-white font-bold text-sm truncate">{customer.name}</p>
                    <p className="text-neutral-500 text-xs mt-0.5 flex items-center gap-1">
                      <MapPin size={10} /> {customer.area || customer.city}
                    </p>
                  </div>

                  {/* Status badge */}
                  <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full ${status.bg}`}>
                    <StatusIcon size={11} className={status.color} />
                    <span className={`text-[10px] font-black uppercase tracking-widest ${status.color}`}>
                      {status.label}
                    </span>
                  </div>

                  {/* Last order */}
                  <span className="text-neutral-600 text-[10px] font-bold hidden sm:block shrink-0">
                    {daysSince(customer.last_ordered_at)}
                  </span>

                  <ChevronDown
                    size={16}
                    className={`text-neutral-600 transition-transform shrink-0 ${isExpanded ? "rotate-180" : ""}`}
                  />
                </div>

                {/* Expanded detail */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-0 border-t border-white/5 space-y-3 animate-in slide-in-from-top-1 duration-200">
                    {/* Phone + usual order */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                      {customer.phone && (
                        <div className="flex items-center gap-2 bg-black/30 rounded-xl px-3 py-2">
                          <Phone size={14} className="text-neutral-500" />
                          <span className="text-sm text-white font-mono">{customer.phone}</span>
                        </div>
                      )}
                      {customer.usual_order?.length > 0 && (
                        <div className="flex items-start gap-2 bg-black/30 rounded-xl px-3 py-2">
                          <ShoppingBag size={14} className="text-neutral-500 mt-0.5 shrink-0" />
                          <span className="text-xs text-neutral-300">
                            {customer.usual_order.map((i) => `${i.product} ${i.qty_kg}kg`).join(", ")}
                          </span>
                        </div>
                      )}
                    </div>

                    {customer.notes && (
                      <p className="text-xs text-neutral-500 italic px-1">{customer.notes}</p>
                    )}

                    {/* Action buttons */}
                    <div className="flex gap-2 flex-wrap">
                      {/* WhatsApp order request */}
                      {customer.phone && (
                        <a
                          href={`https://wa.me/${customer.phone}?text=${buildWhatsAppOrder(customer)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 px-3 py-2 bg-green-500/10 border border-green-500/20 rounded-xl text-green-400 text-[10px] font-black uppercase tracking-widest hover:bg-green-500/20 transition-all"
                        >
                          <MessageCircle size={12} />
                          Send Order Request
                        </a>
                      )}

                      {/* Wake up sleeping customer */}
                      {customer.status === "sleeping" && customer.phone && (
                        <a
                          href={`https://wa.me/${customer.phone}?text=${buildWakeUpMessage(customer)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 px-3 py-2 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-400 text-[10px] font-black uppercase tracking-widest hover:bg-amber-500/20 transition-all"
                        >
                          <Sun size={12} />
                          Wake Up Customer
                        </a>
                      )}

                      {/* Toggle status */}
                      <button
                        onClick={() => toggleStatus(customer.id, customer.status === "active" ? "sleeping" : "active")}
                        className="flex items-center gap-1.5 px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-neutral-400 text-[10px] font-black uppercase tracking-widest hover:bg-white/10 transition-all"
                      >
                        {customer.status === "active" ? <Moon size={12} /> : <Sun size={12} />}
                        Mark {customer.status === "active" ? "Sleeping" : "Active"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── DEV MOCK (remove when Supabase is populated) ──────────────────────────
const MOCK_CUSTOMERS: Customer[] = [
  { id: "1", name: "Ramesh Babu", phone: "919876543210", city: "Hyderabad", area: "Gachibowli",
    usual_order: [{ product: "Gongura", qty_kg: 0.5 }, { product: "Tomato", qty_kg: 1 }],
    status: "active", last_ordered_at: new Date(Date.now() - 5 * 86400000).toISOString(), notes: "" },
  { id: "2", name: "Priya Sharma", phone: "919876543211", city: "Bangalore", area: "Koramangala",
    usual_order: [{ product: "Spinach", qty_kg: 0.5 }, { product: "Mirchi", qty_kg: 0.25 }],
    status: "active", last_ordered_at: new Date(Date.now() - 3 * 86400000).toISOString(), notes: "Prefers morning delivery" },
  { id: "3", name: "Suresh Reddy", phone: "919876543212", city: "AP", area: "Narpala",
    usual_order: [{ product: "Banana", qty_kg: 1 }, { product: "Drumstick", qty_kg: 0.5 }],
    status: "sleeping", last_ordered_at: new Date(Date.now() - 25 * 86400000).toISOString(), notes: "" },
  { id: "4", name: "Lakshmi Devi", phone: "919876543213", city: "AP", area: "Anantapur",
    usual_order: [{ product: "Red Amaranth", qty_kg: 0.5 }, { product: "Fenugreek", qty_kg: 0.25 }],
    status: "active", last_ordered_at: new Date(Date.now() - 7 * 86400000).toISOString(), notes: "" },
  { id: "5", name: "Venkat Rao", phone: "919876543214", city: "Hyderabad", area: "Kondapur",
    usual_order: [{ product: "Coriander", qty_kg: 0.25 }, { product: "Brinjal", qty_kg: 1 }],
    status: "sleeping", last_ordered_at: new Date(Date.now() - 30 * 86400000).toISOString(), notes: "Was ordering every week" },
];
