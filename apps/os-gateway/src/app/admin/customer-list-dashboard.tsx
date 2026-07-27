"use client";

import { useState, useEffect, useRef } from "react";
import Papa from "papaparse";
import {
  Users, MapPin, Phone, ShoppingBag, Moon, Sun,
  MessageCircle, Search, ChevronDown, RefreshCw,
  UserPlus, Send, Filter, Upload, Download, Check, AlertTriangle, XCircle, Plus
} from "lucide-react";
import { getSupabase } from "../../lib/supabase";
import { normalizePhone, formatPhoneForDisplay } from "@/lib/customers/phone-normalizer";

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

  // Quick Add State
  const [addName, setAddName] = useState("");
  const [addPhone, setAddPhone] = useState("");
  const [addArea, setAddArea] = useState("");
  const [addAddress, setAddAddress] = useState("");
  const [addNotes, setAddNotes] = useState("");
  const [addLoading, setAddLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  // Bulk Import State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [bulkPreview, setBulkPreview] = useState<any[] | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkResult, setBulkResult] = useState<any | null>(null);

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

  const showToast = (msg: string, type: "success" | "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 5000);
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizePhone(addPhone);
    if (!normalized) {
      showToast("Invalid phone number", "error");
      return;
    }
    setAddLoading(true);
    try {
      const res = await fetch("/api/admin/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: addName, phone: addPhone, area: addArea, address: addAddress, notes: addNotes })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add customer");
      showToast("Customer added", "success");
      setAddName(""); setAddPhone(""); setAddArea(""); setAddAddress(""); setAddNotes("");
      fetchCustomers();
    } catch (err: any) {
      if (err.message.includes("already exists")) showToast(`Customer already exists: ${addName}`, "error");
      else showToast(err.message, "error");
    } finally {
      setAddLoading(false);
    }
  };

  const downloadTemplate = () => {
    const csv = 'name,phone,area,address,notes\nJohn Doe,9441500001,Narpala,Flat 4B,Regular customer';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'customer_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadErrorReport = () => {
    if (!bulkResult || !bulkResult.errors) return;
    const csv = Papa.unparse(bulkResult.errors.map((e: any) => ({
        Row: e.row,
        Name: e.name || "",
        Phone: e.phone ? '******' + e.phone.slice(-4) : "",
        Reason: e.reason
    })));
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'import_errors.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results: any) => {
        if (!results.meta.fields?.includes("name") || !results.meta.fields?.includes("phone")) {
          showToast("Missing required column: name or phone. Please use the template.", "error");
          return;
        }
        if (results.data.length > 500) {
          showToast("Maximum 500 rows per import. Split your CSV.", "error");
          return;
        }
        setBulkPreview(results.data);
      }
    });
    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const confirmBulkImport = async () => {
    if (!bulkPreview) return;
    setBulkLoading(true);
    try {
      const res = await fetch("/api/admin/customers/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customers: bulkPreview })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bulk import failed");
      setBulkResult(data);
      setBulkPreview(null);
      fetchCustomers();
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setBulkLoading(false);
    }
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

  const normalizedPhonePreview = addPhone ? normalizePhone(addPhone) : null;

  return (
    <div className="space-y-6 relative">
      {/* ── TOAST ── */}
      {toast && (
        <div className={`fixed top-4 right-4 px-4 py-3 rounded-xl shadow-xl z-50 flex items-center gap-2 text-sm font-bold ${toast.type === "success" ? "bg-emerald-500 text-black" : "bg-red-500 text-white"}`}>
          {toast.type === "success" ? <Check size={16} /> : <AlertTriangle size={16} />}
          {toast.msg}
        </div>
      )}

      {/* ── QUICK ADD & IMPORT ── */}
      <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-5">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-sm font-black uppercase tracking-widest text-white flex items-center gap-2"><UserPlus size={16}/> Quick Add Customer</h2>
          <div className="flex gap-2">
            <button onClick={downloadTemplate} className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-xs font-bold text-neutral-400 transition-colors">
              <Download size={14}/> CSV Template
            </button>
            <input type="file" accept=".csv" ref={fileInputRef} onChange={handleFileUpload} className="hidden" />
            <button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 rounded-lg text-xs font-bold transition-colors">
              <Upload size={14}/> Bulk Import
            </button>
          </div>
        </div>
        
        <form onSubmit={handleQuickAdd} className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-start">
          <div className="sm:col-span-1">
            <input required placeholder="Name *" value={addName} onChange={e => setAddName(e.target.value)} className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none" />
          </div>
          <div className="sm:col-span-1 relative">
            <input required placeholder="Phone *" value={addPhone} onChange={e => setAddPhone(e.target.value)} className={`w-full bg-black/50 border rounded-lg px-3 py-2 text-sm text-white outline-none ${addPhone && !normalizedPhonePreview ? 'border-red-500 focus:border-red-500' : 'border-white/10 focus:border-emerald-500'}`} />
            {addPhone && (
              <div className="absolute -bottom-5 left-1 text-[10px] font-mono">
                {normalizedPhonePreview ? <span className="text-emerald-400">→ {normalizedPhonePreview}</span> : <span className="text-red-400">Invalid</span>}
              </div>
            )}
          </div>
          <div className="sm:col-span-1">
            <input placeholder="Area" value={addArea} onChange={e => setAddArea(e.target.value)} className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none" />
          </div>
          <div className="sm:col-span-1">
            <input placeholder="Address" value={addAddress} onChange={e => setAddAddress(e.target.value)} className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none" />
          </div>
          <div className="sm:col-span-1">
            <input placeholder="Notes" value={addNotes} onChange={e => setAddNotes(e.target.value)} className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none" />
          </div>
          <div className="sm:col-span-1">
            <button type="submit" disabled={addLoading || (addPhone.length > 0 && !normalizedPhonePreview)} className="w-full h-[38px] flex justify-center items-center gap-2 bg-emerald-500 text-black font-black uppercase tracking-widest text-[11px] rounded-lg disabled:opacity-50 hover:bg-emerald-400 transition-colors">
              {addLoading ? "..." : <><Plus size={14}/> Add</>}
            </button>
          </div>
        </form>
      </div>

      {/* ── BULK PREVIEW MODAL ── */}
      {bulkPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#111] border border-white/10 rounded-2xl p-6 w-full max-w-3xl max-h-[80vh] overflow-auto">
            <h2 className="text-lg font-black text-white mb-4">Bulk Import Preview</h2>
            <p className="text-neutral-400 text-sm mb-4">You are about to import <b className="text-white">{bulkPreview.length}</b> customers. Here are the first 5 rows:</p>
            <div className="bg-black/50 rounded-xl overflow-hidden mb-6">
              <table className="w-full text-left text-sm text-neutral-300">
                <thead className="bg-white/5 font-bold text-white text-xs uppercase">
                  <tr><th className="p-3">Name</th><th className="p-3">Phone</th><th className="p-3">Area</th></tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {bulkPreview.slice(0, 5).map((r, i) => (
                    <tr key={i}>
                      <td className="p-3">{r.name}</td>
                      <td className="p-3 font-mono">{r.phone}</td>
                      <td className="p-3">{r.area}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-3">
              <button onClick={() => setBulkPreview(null)} className="px-5 py-2.5 rounded-xl font-bold text-neutral-400 hover:text-white transition-colors">Cancel</button>
              <button onClick={confirmBulkImport} disabled={bulkLoading} className="px-5 py-2.5 bg-blue-500 text-white font-black rounded-xl hover:bg-blue-400 transition-colors disabled:opacity-50">
                {bulkLoading ? "Importing..." : `Confirm Import of ${bulkPreview.length}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── BULK RESULT ── */}
      {bulkResult && (
        <div className="bg-[#111] border border-white/10 rounded-2xl p-5 mb-6">
          <div className="flex justify-between items-start mb-4">
            <h2 className="text-sm font-black uppercase tracking-widest text-white">Import Complete</h2>
            <button onClick={() => setBulkResult(null)} className="text-neutral-500 hover:text-white"><XCircle size={18}/></button>
          </div>
          <div className="grid grid-cols-3 gap-4 mb-4">
            <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-xl text-emerald-400 flex flex-col items-center">
              <span className="text-2xl font-black">{bulkResult.inserted}</span>
              <span className="text-[10px] font-bold uppercase tracking-widest">Added</span>
            </div>
            <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl text-amber-400 flex flex-col items-center">
              <span className="text-2xl font-black">{bulkResult.skipped_duplicate}</span>
              <span className="text-[10px] font-bold uppercase tracking-widest">Duplicates</span>
            </div>
            <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-xl text-red-400 flex flex-col items-center">
              <span className="text-2xl font-black">{bulkResult.skipped_invalid}</span>
              <span className="text-[10px] font-bold uppercase tracking-widest">Invalid</span>
            </div>
          </div>
          {bulkResult.errors?.length > 0 && (
            <div className="mt-4">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-bold text-red-400">Errors ({bulkResult.errors.length})</span>
                <button onClick={downloadErrorReport} className="text-[10px] font-bold text-neutral-400 hover:text-white flex items-center gap-1"><Download size={12}/> Download Report</button>
              </div>
              <div className="bg-black/50 border border-white/5 rounded-lg max-h-40 overflow-auto p-2 space-y-1">
                {bulkResult.errors.map((e: any, i: number) => (
                  <div key={i} className="text-xs flex gap-3 text-neutral-400">
                    <span className="text-white/40 w-12 shrink-0">Row {e.row}</span>
                    <span className="font-bold text-neutral-300 w-24 truncate">{e.name || "-"}</span>
                    <span className="font-mono w-24 shrink-0">{e.phone ? '******' + e.phone.slice(-4) : "-"}</span>
                    <span className="text-red-400/80 truncate">{e.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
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
                          <span className="text-sm text-white font-mono">{formatPhoneForDisplay(customer.phone)}</span>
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
                          href={`https://wa.me/${customer.phone}?text=${encodeURIComponent('Hi ' + customer.name + '...')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 px-3 py-2 bg-[#25D366]/10 border border-[#25D366]/20 rounded-xl text-[#25D366] text-[10px] font-black uppercase tracking-widest hover:bg-[#25D366]/20 transition-all"
                        >
                          <MessageCircle size={12} />
                          WhatsApp
                        </a>
                      )}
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
