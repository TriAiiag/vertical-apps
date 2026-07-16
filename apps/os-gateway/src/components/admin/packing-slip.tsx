"use client"

import { Printer, MapPin, Activity, CheckCircle } from "lucide-react";

interface PackingSlipProps {
    customerName: string;
    apartment: string;
    vitalityGoal: string;
    items: { name: string; qty: number; unit: string }[];
    totalWeight: number;
    onClose: () => void;
}

export function PackingSlip({ customerName, apartment, vitalityGoal, items, totalWeight, onClose }: PackingSlipProps) {
    const handlePrint = () => {
        window.print();
    };

    return (
        <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-white text-black w-full max-w-md rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in duration-300">
                {/* 🖨️ PRINT-ONLY HEADER (Hidden in UI) */}
                <div className="hidden print:block p-8 border-b-2 border-dashed border-black">
                    <h1 className="text-3xl font-black uppercase tracking-tighter">Jayeone Farms</h1>
                    <p className="text-sm font-bold mt-1">Direct from Village ➡️ Your Home</p>
                </div>

                <div className="p-8 space-y-6">
                    <div className="flex justify-between items-start">
                        <div>
                            <h2 className="text-2xl font-black uppercase leading-tight">{customerName}</h2>
                            <p className="text-neutral-500 font-bold flex items-center gap-1 mt-1">
                                <MapPin size={14} /> {apartment}
                            </p>
                        </div>
                        <div className="bg-black text-white px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest">
                            {vitalityGoal}
                        </div>
                    </div>

                    <div className="h-px w-full bg-neutral-100" />

                    <div className="space-y-4">
                        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400">Harvest Details</h3>
                        <div className="space-y-2">
                            {items.map((item, idx) => (
                                <div key={idx} className="flex justify-between items-center py-2 border-b border-neutral-50 transition-colors hover:bg-neutral-50 px-2 rounded-xl">
                                    <span className="font-bold">{item.name}</span>
                                    <span className="font-black">{item.qty} {item.unit}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="bg-neutral-950 p-6 rounded-2xl text-white flex justify-between items-center">
                        <div className="space-y-1">
                            <p className="text-[10px] font-bold uppercase tracking-widest opacity-50">Total Actual Weight</p>
                            <p className="text-2xl font-black tracking-tighter">{totalWeight.toFixed(2)} kg</p>
                        </div>
                        <CheckCircle size={32} className="text-emerald-500" />
                    </div>

                    <div className="flex gap-4 print:hidden">
                        <button
                            onClick={onClose}
                            className="flex-1 px-6 py-4 bg-neutral-100 text-black font-black text-[10px] uppercase tracking-widest rounded-2xl hover:bg-neutral-200 transition-all"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handlePrint}
                            className="flex-1 px-6 py-4 bg-emerald-500 text-black font-black text-[10px] uppercase tracking-widest rounded-2xl flex items-center justify-center gap-2 hover:scale-105 transition-all shadow-xl shadow-emerald-500/20"
                        >
                            <Printer size={16} />
                            Print Label
                        </button>
                    </div>

                    <p className="text-center text-[8px] font-bold text-neutral-400 uppercase tracking-widest print:mt-12">
                        Packed Fresh at 4:30 AM • Jayeone OS v1.0
                    </p>
                </div>
            </div>

            {/* Print Styles */}
            <style jsx global>{`
                @media print {
                    body * {
                        visibility: hidden;
                    }
                    #print-section, #print-section * {
                        visibility: visible;
                    }
                    #print-section {
                        position: absolute;
                        left: 0;
                        top: 0;
                        width: 100%;
                    }
                }
            `}</style>
        </div>
    );
}
