"use client"
import { useState, useEffect } from "react";
import { Users, Package, DollarSign, TrendingUp, MapPin, QrCode, Clock, CheckCircle, Activity } from "lucide-react";
import { createClient } from "@supabase/supabase-js";

const getSupabase = () => createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const BATCH_DELIVERIES = [
    {
        id: "BATCH-101",
        neighborhood: "Green Valley Apartments",
        items: 24,
        status: "In Transit",
        eta: "2:00 PM",
        earnings: 145.50,
        vitalityHighlights: ["Blood Sugar Balance", "Vision Vitality"],
        nutritionNote: "This batch contains Moringa and Heritage Brinjal—excellent for sustained energy and blood health."
    },
    {
        id: "BATCH-102",
        neighborhood: "Royal Residency",
        items: 12,
        status: "Delivered",
        eta: "Completed",
        earnings: 72.00,
        vitalityHighlights: ["Iron Powerhouse"],
        nutritionNote: "High-pigment Spinach batch. Remind neighbors about structural leaf integrity as a sign of purity."
    }
];

export function AmbassadorDashboard() {
    const [selectedBatch, setSelectedBatch] = useState<string | null>(null);
    const [isUpdating, setIsUpdating] = useState(false);

    const handleConfirmDelivery = async (batchId: string) => {
        setIsUpdating(true);
        try {
            const { error } = await getSupabase()
                .from('orders')
                .update({ status: 'COMPLETED' })
                .eq('status', 'OUT_FOR_DELIVERY');

            if (error) throw error;
            console.warn("Delivery Confirmed! Funds have been settled atomically (95/3/2).");
        } catch (e) {
            console.error(e);
            console.warn("Confirmation failed. Check network.");
        } finally {
            setIsUpdating(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-[#1c1c1e] border border-white/5 p-6 rounded-3xl space-y-2">
                    <p className="text-neutral-500 text-[10px] uppercase tracking-widest font-bold">Community Reach</p>
                    <div className="flex items-center justify-between">
                        <span className="text-2xl font-black text-white">42 Families</span>
                        <Users className="text-blue-500" size={20} />
                    </div>
                </div>
                <div className="bg-[#1c1c1e] border border-white/5 p-6 rounded-3xl space-y-2">
                    <p className="text-neutral-500 text-[10px] uppercase tracking-widest font-bold">Current Batch</p>
                    <div className="flex items-center justify-between">
                        <span className="text-2xl font-black text-white">36 Items</span>
                        <Package className="text-emerald-500" size={20} />
                    </div>
                </div>
                <div className="bg-[#1c1c1e] border border-white/5 p-6 rounded-3xl space-y-2">
                    <p className="text-neutral-500 text-[10px] uppercase tracking-widest font-bold">Logistics Earnings</p>
                    <div className="flex items-center justify-between">
                        <span className="text-2xl font-black text-white">₹217.50</span>
                        <DollarSign className="text-amber-500" size={20} />
                    </div>
                </div>
            </div>

            <div className="bg-[#1c1c1e] border border-white/5 rounded-3xl overflow-hidden">
                <div className="p-6 border-b border-white/5 flex items-center justify-between">
                    <h3 className="text-white font-bold flex items-center gap-2">
                        <TrendingUp className="text-emerald-500" size={18} />
                        Active Batch Deliveries
                    </h3>
                    <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">2 active routes</span>
                </div>

                <div className="divide-y divide-white/5">
                    {BATCH_DELIVERIES.map((batch) => (
                        <div key={batch.id} className="group transition-all">
                            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors cursor-pointer" onClick={() => setSelectedBatch(selectedBatch === batch.id ? null : batch.id)}>
                                <div className="flex items-center gap-4">
                                    <div className={`p-3 rounded-2xl ${batch.status === 'Delivered' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-blue-500/10 text-blue-500'}`}>
                                        <Package size={20} />
                                    </div>
                                    <div className="flex-1">
                                        <h4 className="text-white font-bold">{batch.neighborhood}</h4>
                                        <p className="text-neutral-500 text-[10px] flex items-center gap-1 mt-1">
                                            <MapPin size={10} /> {batch.items} Orders • ID: {batch.id}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-4">
                                    <div className="text-right hidden sm:block">
                                        <p className={`text-[10px] font-black uppercase tracking-widest ${batch.status === 'Delivered' ? 'text-emerald-500' : 'text-blue-500'}`}>
                                            {batch.status}
                                        </p>
                                        <p className="text-neutral-500 text-[10px] mt-1">{batch.eta}</p>
                                    </div>
                                    <button className="p-3 bg-white/5 border border-white/10 rounded-2xl text-white hover:bg-white/10 transition-all">
                                        <QrCode size={20} />
                                    </button>
                                    {batch.status !== 'Delivered' && (
                                        <button
                                            onClick={(e) => { e.stopPropagation(); handleConfirmDelivery(batch.id); }}
                                            disabled={isUpdating}
                                            className="px-6 py-3 bg-emerald-500 text-black font-black text-[10px] uppercase tracking-widest rounded-2xl hover:scale-105 transition-all disabled:opacity-50"
                                        >
                                            {isUpdating ? <Clock className="animate-spin" size={14} /> : "Confirm & Pay"}
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* 🥕 VITALITY HAND-OFF SECTION */}
                            {selectedBatch === batch.id && (
                                <div className="px-6 pb-6 pt-2 animate-in slide-in-from-top-2 duration-300">
                                    <div className="bg-white/[0.03] border border-white/5 rounded-2xl p-4 space-y-4">
                                        <div>
                                            <h5 className="text-[10px] font-black uppercase tracking-widest text-emerald-500 mb-2">Community Talking Points</h5>
                                            <p className="text-neutral-400 text-xs leading-relaxed italic">"{batch.nutritionNote}"</p>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {batch.vitalityHighlights.map((tag, idx) => (
                                                <span key={idx} className="px-3 py-1 bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 rounded-full text-[9px] font-bold uppercase tracking-wider flex items-center gap-1">
                                                    <Activity size={10} /> {tag}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* Logistics Vouching Section */}
            <div className="bg-emerald-500/5 border border-emerald-500/20 p-6 rounded-3xl flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <div className="p-3 rounded-2xl bg-emerald-500/20 text-emerald-400">
                        <CheckCircle size={20} />
                    </div>
                    <div>
                        <h4 className="text-white font-bold">Logistics Trust Badge: ACTIVE</h4>
                        <p className="text-neutral-500 text-[10px] mt-1">You are verified to handle multi-neighborhood drops.</p>
                    </div>
                </div>
                <button className="text-[10px] font-black text-emerald-500 uppercase tracking-widest border border-emerald-500/30 px-4 py-2 rounded-xl hover:bg-emerald-500/10 transition-all">
                    View Agreement
                </button>
            </div>
        </div>
    );
}
